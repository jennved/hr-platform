from django.db import transaction
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework import serializers as s
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from .models import (
    Application,
    Assessment,
    Audit,
    Candidate,
    Interview,
    Resume,
    Stage,
    Transition,
    User,
    Vacancy,
)
from .services import ADMIN, LEAD, PANEL, RECRUITER, allowed, log, move, role, schedule


class StaffAccess(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        view.kind = role(request.user)
        return view.kind in view.access.get(
            view.action, view.read if request.method in ("GET", "HEAD") else ()
        )


class Person(s.ModelSerializer):
    role = s.SerializerMethodField()

    def get_role(self, obj) -> str:
        return role(obj) or ""

    class Meta:
        model = User
        fields = ["id", "username", "role"]


class VacancyData(s.ModelSerializer):
    class Meta:
        model = Vacancy
        fields = ["id", "title", "active"]


class CandidateData(s.ModelSerializer):
    resumes = s.PrimaryKeyRelatedField(source="resume_set", many=True, read_only=True)

    class Meta:
        model = Candidate
        fields = ["id", "name", "email", "resumes"]


class Change(s.ModelSerializer):
    actor = s.CharField(source="actor.username", read_only=True)

    class Meta:
        model = Transition
        fields = ["actor", "before", "after", "created", "comment"]


class ApplicationData(s.ModelSerializer):
    name = s.CharField(source="candidate.name", read_only=True)
    title = s.CharField(source="vacancy.title", read_only=True)
    allowed_transitions = s.SerializerMethodField()
    history = Change(source="transition_set", many=True, read_only=True)

    def get_allowed_transitions(self, obj) -> list[str]:
        return allowed(self.context["request"].user, obj)

    class Meta:
        model = Application
        fields = [
            "id",
            "candidate",
            "vacancy",
            "name",
            "title",
            "stage",
            "allowed_transitions",
            "history",
        ]
        read_only_fields = ["stage"]


class MoveData(s.Serializer):
    stage = s.ChoiceField(choices=Stage.choices)
    comment = s.CharField(required=False, allow_blank=True, max_length=500)


class Rating(s.ModelSerializer):
    score = s.IntegerField(min_value=1, max_value=5)

    class Meta:
        model = Assessment
        fields = ["score", "comment"]


class Meeting(s.ModelSerializer):
    name = s.CharField(source="application.candidate.name", read_only=True)
    person = s.CharField(source="interviewer.username", read_only=True)
    assessment = Rating(read_only=True, allow_null=True)

    class Meta:
        model = Interview
        fields = [
            "id",
            "application",
            "interviewer",
            "start",
            "end",
            "name",
            "person",
            "assessment",
        ]


class FileData(s.ModelSerializer):
    class Meta:
        model = Resume
        fields = ["id", "file"]

    def validate_file(self, f):
        if (
            f.size > 5 * 1024**2
            or not f.name.lower().endswith(".pdf")
            or f.content_type != "application/pdf"
            or f.read(5) != b"%PDF-"
        ):
            raise s.ValidationError("Нужен PDF до 5 МБ")
        f.seek(max(0, f.size - 1024))
        if b"%%EOF" not in f.read():
            raise s.ValidationError("Повреждённый PDF")
        f.seek(0)
        return f


class Event(s.ModelSerializer):
    actor = s.CharField(source="actor.username", read_only=True)

    class Meta:
        model = Audit
        fields = ["id", "actor", "action", "target", "created"]


class Read(viewsets.ReadOnlyModelViewSet):
    permission_classes = [StaffAccess]
    read = (RECRUITER, LEAD, PANEL)
    access = {}
    kind = None
    ordering = ["-id"]
    ordering_fields = ["id"]


class Create(mixins.CreateModelMixin, Read):
    access = {"create": [RECRUITER]}

    @transaction.atomic
    def perform_create(self, serializer):
        log(self.request.user, serializer.save(), "Создание")


class People(Read):
    serializer_class = Person
    queryset = User.objects.filter(groups__name=PANEL, is_active=True).prefetch_related(
        "groups"
    )
    search_fields = ["username"]
    read = (RECRUITER,)

    @extend_schema(responses=Person)
    @action(detail=False)
    def me(self, request):
        return Response(Person(request.user).data)

    access = {"me": [RECRUITER, LEAD, PANEL, ADMIN]}


class Vacancies(Create):
    queryset = Vacancy.objects.all()
    serializer_class = VacancyData
    search_fields = ["title"]
    filterset_fields = ["active"]
    ordering_fields = ["id", "title"]

    def get_queryset(self):
        if self.kind == RECRUITER:
            return self.queryset.filter(recruiter=self.request.user)
        if self.kind == LEAD:
            return self.queryset.filter(team=self.request.user)
        return (
            self.queryset.filter(
                application__interview__interviewer_id=self.request.user.pk
            ).distinct()
            if self.kind == PANEL
            else self.queryset.none()
        )

    @transaction.atomic
    def perform_create(self, serializer):
        obj = serializer.save(recruiter=self.request.user)
        obj.team.set(User.objects.filter(groups__name=LEAD))
        log(self.request.user, obj, "Вакансия открыта")


def visible(view):
    q = Application.objects.all()
    if view.kind == RECRUITER:
        return q.filter(vacancy__recruiter=view.request.user)
    if view.kind == LEAD:
        return q.filter(vacancy__team=view.request.user)
    if view.kind == PANEL:
        return q.filter(interview__interviewer=view.request.user).distinct()
    return q.none()


class Candidates(Create):
    queryset = Candidate.objects.prefetch_related("resume_set")
    serializer_class = CandidateData
    search_fields = ["name", "email"]
    ordering_fields = ["id", "name"]
    access = {**Create.access, "resumes": [RECRUITER]}

    def get_queryset(self):
        if self.kind == RECRUITER:
            return self.queryset.filter(owner=self.request.user)
        return self.queryset.filter(pk__in=visible(self).values("candidate"))

    @transaction.atomic
    def perform_create(self, serializer):
        log(
            self.request.user,
            serializer.save(owner=self.request.user),
            "Добавлен кандидат",
        )

    @extend_schema(request=FileData, responses={201: FileData})
    @action(detail=True, methods=["post"], parser_classes=[MultiPartParser])
    @transaction.atomic
    def resumes(self, request, pk=None):
        obj = self.get_object()
        data = FileData(data=request.data)
        data.is_valid(raise_exception=True)
        doc = data.save(candidate=obj)
        log(request.user, doc, "Загружено резюме")
        return Response({"id": doc.pk, "file": f"/api/resumes/{doc.pk}/"}, status=201)


class Files(mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    permission_classes = [StaffAccess]
    read = Read.read
    access = {}
    queryset = Resume.objects.all()
    serializer_class = FileData

    @extend_schema(responses={(200, "application/pdf"): bytes})
    def retrieve(self, request, pk=None):
        q = (
            self.queryset.filter(candidate__owner=request.user)
            if self.kind == RECRUITER
            else self.queryset.filter(
                candidate_id__in=visible(self).values("candidate")
            )
        )
        return FileResponse(
            get_object_or_404(q, pk=pk).file.open(),
            as_attachment=True,
            filename="resume.pdf",
        )


class Applications(Create):
    queryset = Application.objects.all()
    serializer_class = ApplicationData
    filterset_fields = ["vacancy", "stage"]
    search_fields = ["candidate__name", "vacancy__title"]
    access = {**Create.access, "transition": [RECRUITER, LEAD]}

    def get_queryset(self):
        return (
            visible(self)
            .select_related("vacancy", "candidate")
            .prefetch_related("vacancy__team", "transition_set__actor")
        )

    @transaction.atomic
    def perform_create(self, serializer):
        data = serializer.validated_data
        get_object_or_404(
            Vacancy, recruiter=self.request.user, pk=data["vacancy"].pk, active=True
        )
        get_object_or_404(Candidate, owner=self.request.user, pk=data["candidate"].pk)
        super().perform_create(serializer)

    @extend_schema(request=MoveData, responses=ApplicationData)
    @action(detail=True, methods=["post"])
    def transition(self, request, pk=None):
        obj = self.get_object()
        data = MoveData(data=request.data)
        data.is_valid(raise_exception=True)
        return Response(
            self.get_serializer(move(request.user, obj.pk, **data.validated_data)).data
        )


class Meetings(Create):
    queryset = Interview.objects.all()
    serializer_class = Meeting
    ordering = ["start"]
    ordering_fields = ["start", "id"]
    filterset_fields = ["interviewer", "application"]
    search_fields = ["application__candidate__name"]
    access = {**Create.access, "assessment": [PANEL]}

    def get_queryset(self):
        q = self.queryset.filter(application__in=visible(self)).select_related(
            "application__candidate", "interviewer", "assessment"
        )
        return q.filter(interviewer=self.request.user) if self.kind == PANEL else q

    def perform_create(self, serializer):
        serializer.instance = schedule(self.request.user, **serializer.validated_data)

    @extend_schema(request=Rating, responses=Rating)
    @action(detail=True, methods=["post"])
    @transaction.atomic
    def assessment(self, request, pk=None):
        obj = self.get_object()
        data = Rating(data=request.data)
        data.is_valid(raise_exception=True)
        result, _ = Assessment.objects.update_or_create(
            interview=obj, defaults=data.validated_data
        )
        log(request.user, result, "Оценка интервью")
        return Response(Rating(result).data)


class Events(Read):
    queryset = Audit.objects.select_related("actor")
    read = (ADMIN,)
    serializer_class = Event
    search_fields = ["actor__username", "action", "target"]
    filterset_fields = ["actor", "action"]
