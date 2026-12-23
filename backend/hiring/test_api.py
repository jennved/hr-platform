from datetime import timedelta
from unittest.mock import patch

from django.core.management import call_command
from django.utils.timezone import now
from rest_framework.test import APITestCase

from .models import Application, Audit, Interview, Stage, Transition, User
from .services import move


class Platform(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo", allow_demo=True)

    def login(self, name="recruiter"):
        self.user = User.objects.get(username=name)
        self.client.force_authenticate(self.user)

    def setUp(self):
        self.login()
        self.a = Application.objects.filter(stage="new").first()
        self.path = f"/api/applications/{self.a.pk}/"
        self.i = Interview.objects.first()

    def post(self, path, **data):
        return self.client.post("/api/" + path + "/", data, format="json").status_code

    def test_seed(self):
        call_command("seed_demo", allow_demo=True)
        self.assertEqual(Application.objects.count(), 8)

    def test_anon(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.path).status_code, 401)

    def test_jwt(self):
        self.client.force_authenticate(None)
        r = self.client.post(
            "/api/token/", {"username": "lead", "password": "Demo-HR-2026"}
        )
        self.assertEqual(self.post("token/refresh", refresh=r.data["refresh"]), 200)

    def test_me(self):
        self.assertEqual(self.client.get("/api/people/me/").data["role"], "recruiter")

    def test_vacancy(self):
        self.assertEqual(self.post("vacancies", title="Аналитик"), 201)

    def test_candidate(self):
        self.assertEqual(
            self.post("candidates", name="Ира", email="ira@example.org"), 201
        )

    def test_bad_email(self):
        self.assertEqual(self.post("candidates", name="Ира", email="ira"), 400)

    def test_application(self):
        self.assertEqual(
            self.post(
                "applications",
                vacancy=self.a.vacancy_id,
                candidate=Application.objects.last().candidate_id,
            ),
            201,
        )

    def test_duplicate(self):
        self.assertEqual(
            self.post(
                "applications", vacancy=self.a.vacancy_id, candidate=self.a.candidate_id
            ),
            400,
        )

    def test_hidden(self):
        self.login("interviewer")
        self.assertEqual(self.client.get(self.path).status_code, 404)

    def test_assigned(self):
        self.login("interviewer")
        self.assertEqual(self.client.get("/api/candidates/").data["count"], 1)

    def test_lead(self):
        self.login("lead")
        self.assertEqual(self.post("vacancies", title="x"), 403)

    def test_audit(self):
        self.login("admin")
        self.assertEqual(self.client.get("/api/audit/").status_code, 200)

    def test_audit_private(self):
        self.assertEqual(self.client.get("/api/audit/").status_code, 403)

    def test_audit_only(self):
        self.login("admin")
        self.assertEqual(self.client.get(self.path).status_code, 403)

    def test_matrix(self):
        for who, edges in {
            "recruiter": {"new": "screen", "screen": "interview", "offer": "hired"},
            "lead": {"interview": "offer"},
            "interviewer": {},
            "admin": {},
        }.items():
            self.login(who)
            for before in Stage.values:
                for after in Stage.values:
                    self.a.stage = before
                    self.a.save()
                    if before in edges and after in (edges[before], "rejected"):
                        self.assertEqual(move(self.user, self.a.pk, after).stage, after)
                    else:
                        from rest_framework.exceptions import ValidationError

                        with self.assertRaises(ValidationError):
                            move(self.user, self.a.pk, after)

    def test_log(self):
        self.assertEqual(
            self.client.post(
                self.path + "transition/", {"stage": "screen"}
            ).status_code,
            200,
        )
        self.assertEqual(Transition.objects.get().before, "new")
        self.assertEqual(Audit.objects.count(), 1)

    def test_rollback(self):
        with (
            patch("hiring.services.log", side_effect=RuntimeError),
            self.assertRaises(RuntimeError),
        ):
            move(self.user, self.a.pk, "screen")
        self.assertFalse(Transition.objects.exists())
        self.a.refresh_from_db()
        self.assertEqual(self.a.stage, "new")

    def meeting(self, start, end):
        return self.post(
            "interviews",
            application=self.i.application_id,
            interviewer=self.i.interviewer_id,
            start=start,
            end=end,
        )

    def test_overlap(self):
        self.assertEqual(self.meeting(self.i.start, self.i.end), 400)

    def test_adjacent(self):
        self.assertEqual(self.meeting(self.i.end, self.i.end + timedelta(hours=1)), 201)

    def test_inverted(self):
        self.assertEqual(self.meeting(self.i.end, now()), 400)

    def test_rate(self):
        self.login("interviewer")
        self.assertEqual(
            self.post(f"interviews/{self.i.pk}/assessment", score=4, comment="OK"), 200
        )

    def test_forbidden_rate(self):
        self.assertEqual(
            self.post(f"interviews/{self.i.pk}/assessment", score=4, comment="OK"), 403
        )

    def test_search(self):
        self.assertEqual(
            self.client.get("/api/candidates/?search=Анна").data["count"], 1
        )

    def test_filter(self):
        self.assertEqual(
            self.client.get("/api/applications/?stage=screen").data["count"], 2
        )

    def test_candidate_queries(self):
        self.client.get(self.path)
        with self.assertNumQueries(3):
            self.client.get("/api/candidates/")

    def test_board_queries(self):
        self.client.get(self.path)
        with self.assertNumQueries(4):
            self.client.get("/api/applications/")

    def test_file(self):
        from tempfile import TemporaryDirectory

        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings

        with TemporaryDirectory() as d, override_settings(MEDIA_ROOT=d):
            path = f"/api/candidates/{self.a.candidate_id}/resumes/"
            for body, status in [
                (b"bad", 400),
                (b"%PDF-x", 400),
                (b"%PDF-1.4\n%%EOF", 201),
            ]:
                r = self.client.post(
                    path,
                    {
                        "file": SimpleUploadedFile(
                            "cv.pdf", body, content_type="application/pdf"
                        )
                    },
                )
                self.assertEqual(r.status_code, status)
            self.assertEqual(self.client.get(r.data["file"]).status_code, 200)
            self.login("interviewer")
            self.assertEqual(self.client.get(r.data["file"]).status_code, 404)

    def test_denied_transition_http(self):
        r = self.client.post(self.path + "transition/", {"stage": "hired"})
        self.assertEqual(r.status_code, 400)
        self.a.refresh_from_db()
        self.assertEqual(self.a.stage, "new")
        self.assertFalse(Transition.objects.exists())

    def test_expired_access(self):
        from rest_framework_simplejwt.tokens import AccessToken

        token = AccessToken.for_user(self.user)
        token.set_exp(lifetime=timedelta(seconds=-5))
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(self.client.get(self.path).status_code, 401)

    def test_health(self):
        self.assertEqual(self.client.get("/healthz/").json()["status"], "ok")
