from datetime import timedelta

from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils.timezone import now

from .models import Application, Assessment, Candidate, Interview, User, Vacancy


class HiringConstraints(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="recruiter")
        self.vacancy = Vacancy.objects.create(title="Аналитик", recruiter=self.user)
        self.candidate = Candidate.objects.create(
            name="Ирина", email="test@example.org"
        )
        self.application = Application.objects.create(
            vacancy=self.vacancy, candidate=self.candidate
        )

    def test_duplicate_application(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Application.objects.create(vacancy=self.vacancy, candidate=self.candidate)

    def test_duration(self):
        start = now()
        with self.assertRaises(IntegrityError), transaction.atomic():
            Interview.objects.create(
                application=self.application,
                interviewer=self.user,
                start=start,
                end=start,
            )

    def test_score(self):
        interview = Interview.objects.create(
            application=self.application,
            interviewer=self.user,
            start=now(),
            end=now() + timedelta(hours=1),
        )
        for score in [0, 6]:
            with self.assertRaises(IntegrityError), transaction.atomic():
                Assessment.objects.create(
                    interview=interview, score=score, comment="Оценка"
                )
