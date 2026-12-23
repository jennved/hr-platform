from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.timezone import now

from hiring.models import Application, Candidate, Interview, Stage, User, Vacancy


class Command(BaseCommand):
    @transaction.atomic
    def handle(self, **kwargs):
        if not settings.DEBUG and not kwargs.get("allow_demo"):
            raise CommandError(
                "Демоданные разрешены только на учебном стенде с --allow-demo"
            )
        users = {}
        for name in ("lead", "interviewer", "recruiter", "admin"):
            u, created = User.objects.get_or_create(username=name)
            if created:
                u.set_password("Demo-HR-2026")
                u.save()
                if name != "admin":
                    u.groups.add(Group.objects.get_or_create(name=name)[0])
                else:
                    u.groups.add(Group.objects.get_or_create(name="audit")[0])
            users[name] = u
        for i, (name, stage) in enumerate(
            zip(
                [
                    "Анна Миронова",
                    "Кирилл Орлов",
                    "Юлия Волкова",
                    "Артём Громов",
                    "Мария Левина",
                    "Илья Беляев",
                    "София Соколова",
                    "Пётр Ким",
                ],
                [*Stage.values, "new", "screen"],
                strict=True,
            )
        ):
            v, _ = Vacancy.objects.get_or_create(
                title="UX-дизайнер" if i < 6 else "Аналитик",
                recruiter=users["recruiter"],
            )
            v.team.add(users["lead"])
            c, _ = Candidate.objects.get_or_create(
                email=f"hr{i}@example.org",
                defaults={"owner": users["recruiter"], "name": name},
            )
            a, created = Application.objects.get_or_create(
                candidate=c, vacancy=v, defaults={"stage": stage}
            )
            if created and stage == "interview":
                start = (now() + timedelta(days=1)).replace(
                    hour=10, minute=0, second=0, microsecond=0
                )
                Interview.objects.create(
                    application=a,
                    interviewer=users["interviewer"],
                    start=start,
                    end=start + timedelta(hours=1),
                )

    def add_arguments(self, parser):
        parser.add_argument("--allow-demo", action="store_true")
