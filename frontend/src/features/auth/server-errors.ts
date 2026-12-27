import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import { ApiError } from "@/services/api-client";

/** Error codes that belong to one specific field rather than the whole form. */
const CODE_TO_FIELD: Record<string, string> = {
  email_taken: "email",
  invalid_invite_code: "invite_code",
  weak_password: "password",
};

/**
 * Put server errors where the user will look for them: on the field when the
 * server names one, otherwise on the form. Returns true when anything was set.
 */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  if (!(error instanceof ApiError)) return false;

  let placed = false;
  for (const fieldError of error.fieldErrors) {
    const name = fieldError.field as Path<T>;
    if (fields.includes(name)) {
      setError(name, { type: "server", message: fieldError.message });
      placed = true;
    }
  }

  const mapped = CODE_TO_FIELD[error.code] as Path<T> | undefined;
  if (mapped && fields.includes(mapped)) {
    setError(mapped, { type: "server", message: error.message }, { shouldFocus: true });
    placed = true;
  }

  if (!placed) {
    setError("root.server" as Path<T>, { type: "server", message: error.message });
  }
  return true;
}
