# Create your views here.
import os

from django.db import connection
from django.http import JsonResponse


def health(request):
    with connection.cursor() as c:
        c.execute("SELECT 1")
    return JsonResponse({"status": "ok", "version": os.getenv("APP_VERSION", "dev")})
