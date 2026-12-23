FROM python:3.12-slim AS build
COPY requirements.txt .
RUN pip wheel --no-cache-dir -w /wheels -r requirements.txt
FROM python:3.12-slim
WORKDIR /app
COPY --from=build /wheels /wheels
RUN pip install --no-cache-dir --no-index /wheels/*.whl && rm -r /wheels
COPY . .
CMD ["gunicorn","config.wsgi","-b","0.0.0.0:8000","-w","2"]
