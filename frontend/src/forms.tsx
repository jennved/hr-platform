import { useId } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { Problem, qc } from "./api";
export const rules: Record<string, z.ZodString> = {
  password: z.string().min(1, "Введите пароль"),
  email: z.string().email("Проверьте адрес почты"),
  score: z.string().regex(/^[1-5]$/, "От 1 до 5"),
};
type Field = [string, string, string?, [number, string][]?];
export function Form({
  fields,
  send,
  label,
}: {
  fields: Field[];
  send: (v: Record<string, string>) => Promise<unknown>;
  label: string;
}) {
  const prefix = useId();
  const schema = z.object(
    Object.fromEntries(
      fields.map(([k]) => [
        k,
        rules[k] ?? z.string().trim().min(1, "Заполните поле"),
      ]),
    ),
  );
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Record<string, string>>({ resolver: zodResolver(schema) });
  const mutation = useMutation({ mutationFn: send });
  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (v) => {
        try {
          await mutation.mutateAsync(v);
          reset();
          await qc.invalidateQueries({ queryKey: ["hr"] });
        } catch (e) {
          if (e instanceof Problem)
            for (const [k, msg] of Object.entries(e.fields))
              setError(fields.some((f) => f[0] === k) ? k : "root", {
                message: [msg].flat().join(" "),
              });
          else setError("root", { message: "Ошибка соединения" });
        }
      })}
    >
      {fields.map(([k, title, type, opts]) => (
        <label key={k}>
          {title}
          {opts ? (
            <select
              aria-label={title}
              aria-invalid={Boolean(errors[k])}
              aria-describedby={prefix + k}
              {...register(k)}
            >
              <option value="">Выберите</option>
              {opts.map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          ) : (
            <input
              autoComplete={k === "password" ? "current-password" : k === "username" ? "username" : undefined}
              type={type || "text"}
              aria-invalid={Boolean(errors[k])}
              aria-describedby={prefix + k}
              {...register(k)}
            />
          )}
          <small id={prefix + k} role="alert">
            {errors[k]?.message}
          </small>
        </label>
      ))}
      <button disabled={isSubmitting}>{label}</button>
      <small role="alert">{errors.root?.message}</small>
      {mutation.isSuccess && label !== "Войти" && <output>Сохранено</output>}
    </form>
  );
}
