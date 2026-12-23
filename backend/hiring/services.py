from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied, ValidationError

from .models import Application, Audit, Interview, Stage, Transition, User

RECRUITER = "recruiter"
LEAD = "lead"
PANEL = "interviewer"
ADMIN = "admin"


def role(user):
    if user.is_superuser:
        return ADMIN
    if hasattr(user, "_hrrole"):
        return user._hrrole
    if any(g.name == "audit" for g in user.groups.all()):
        return ADMIN
    user._hrrole = next(
        (g.name for g in user.groups.all() if g.name in (RECRUITER, LEAD, PANEL)), None
    )
    return user._hrrole


def log(user, obj, action):
    Audit.objects.create(
        actor=user, target=f"{obj._meta.model_name} #{obj.pk}", action=action
    )


def allowed(user, app):
    if role(user) == RECRUITER and app.vacancy.recruiter_id == user.pk:
        return {
            Stage.NEW: [Stage.SCREEN, Stage.REJECTED],
            Stage.SCREEN: [Stage.INTERVIEW, Stage.REJECTED],
            Stage.OFFER: [Stage.HIRED, Stage.REJECTED],
        }.get(app.stage, [])
    if (
        role(user) == LEAD
        and app.stage == Stage.INTERVIEW
        and user in app.vacancy.team.all()
    ):
        return [Stage.OFFER, Stage.REJECTED]
    return []


@transaction.atomic
def move(user, pk, stage, comment=""):
    app = Application.objects.select_for_update().get(pk=pk)
    if stage not in allowed(user, app):
        raise ValidationError({"stage": ["Недопустимый переход. Обновите доску."]})
    Transition.objects.create(
        actor=user, application=app, before=app.stage, after=stage, comment=comment
    )
    log(user, app, f"{app.stage} → {stage}")
    app.stage = stage
    app.save(update_fields=["stage"])
    return app


@transaction.atomic
def schedule(user, application, interviewer, start, end):
    app = get_object_or_404(
        Application.objects.select_for_update(),
        pk=application.pk,
        vacancy__recruiter=user,
    )
    if role(user) != RECRUITER:
        raise PermissionDenied()
    person = get_object_or_404(User.objects.select_for_update(), pk=interviewer.pk)
    if role(person) != PANEL or not person.is_active:
        raise ValidationError({"interviewer": ["Выберите интервьюера"]})
    if app.stage != Stage.INTERVIEW:
        raise ValidationError({"application": ["Требуется этап интервью"]})
    if (
        end <= start
        or Interview.objects.filter(
            interviewer=person, start__lt=end, end__gt=start
        ).exists()
    ):
        raise ValidationError({"end": ["Интервал некорректен или время уже занято"]})
    obj = Interview.objects.create(
        application=app, interviewer=person, start=start, end=end
    )
    log(user, obj, "Назначено интервью")
    return obj
