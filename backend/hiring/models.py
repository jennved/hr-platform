from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import F, Q


class User(AbstractUser):
    pass


class Vacancy(models.Model):
    title = models.CharField(max_length=180)
    recruiter = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name="vacancies"
    )
    team = models.ManyToManyField(User, related_name="team_vacancies")
    active = models.BooleanField(default=True)


class Candidate(models.Model):
    owner = models.ForeignKey(User, on_delete=models.PROTECT, null=True)
    name = models.CharField(max_length=160)
    email = models.EmailField(unique=True)


class Resume(models.Model):
    candidate = models.ForeignKey(Candidate, on_delete=models.CASCADE)
    file = models.FileField(upload_to="resumes/%Y/%m/")
    uploaded = models.DateTimeField(auto_now_add=True)


class Stage(models.TextChoices):
    NEW = "new", "Новый"
    SCREEN = "screen", "Скрининг"
    INTERVIEW = "interview", "Интервью"
    OFFER = "offer", "Оффер"
    HIRED = "hired", "Принят"
    REJECTED = "rejected", "Отказ"


class Application(models.Model):
    vacancy = models.ForeignKey(Vacancy, on_delete=models.PROTECT)
    candidate = models.ForeignKey(Candidate, on_delete=models.PROTECT)
    stage = models.CharField(max_length=16, choices=Stage, default=Stage.NEW)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["vacancy", "candidate"], name="unique_application"
            )
        ]


class Transition(models.Model):
    application = models.ForeignKey(Application, on_delete=models.PROTECT)
    actor = models.ForeignKey(User, on_delete=models.PROTECT)
    before = models.CharField(max_length=16, choices=Stage)
    after = models.CharField(max_length=16, choices=Stage)
    comment = models.TextField(blank=True)
    created = models.DateTimeField(auto_now_add=True)


class Interview(models.Model):
    application = models.ForeignKey(Application, on_delete=models.PROTECT)
    interviewer = models.ForeignKey(User, on_delete=models.PROTECT)
    start = models.DateTimeField()
    end = models.DateTimeField()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(end__gt=F("start")), name="positive_duration"
            )
        ]


class Assessment(models.Model):
    interview = models.OneToOneField(Interview, on_delete=models.PROTECT)
    score = models.PositiveSmallIntegerField()
    comment = models.TextField()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(score__range=(1, 5)), name="valid_rating"
            )
        ]


class Audit(models.Model):
    actor = models.ForeignKey(User, on_delete=models.PROTECT)
    action = models.CharField(max_length=100)
    target = models.CharField(max_length=100)
    created = models.DateTimeField(auto_now_add=True)
