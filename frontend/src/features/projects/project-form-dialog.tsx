"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toaster";
import { FormAlert } from "@/features/auth/components/auth-layout";
import { applyServerErrors } from "@/features/auth/server-errors";
import { ApiError } from "@/services/api-client";

import type { Project, ProjectInput } from "./api";
import { translate, useI18n, type I18n } from "@/i18n";

// As mesmas regras do servidor, para avisar antes de enviar. O servidor
// confere de novo de qualquer forma: a validação do navegador é só conforto.
export function projectSchema(t: I18n["t"] = (key, params) => translate("en", key, params)) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, t("Enter a project name."))
      .max(120, t("Use at most {count} characters.", { count: 120 })),
    description: z
      .string()
      .trim()
      .max(1000, t("Use at most {count} characters.", { count: "1,000" })),
  });
}
type ProjectValues = z.infer<ReturnType<typeof projectSchema>>;

interface ProjectFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sem projeto o diálogo cria um novo; com projeto, edita esse. */
  project?: Project;
  onSubmit: (values: ProjectInput) => Promise<unknown>;
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
  onSubmit,
}: ProjectFormDialogProps) {
  const { t } = useI18n();
  const editing = project !== undefined;
  const form = useForm<ProjectValues>({
    resolver: zodResolver(projectSchema(t)),
    values: { name: project?.name ?? "", description: project?.description ?? "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function submit(values: ProjectValues) {
    try {
      // Descrição vazia vira null: "sem descrição".
      await onSubmit({ name: values.name, description: values.description || null });
      toast.success(editing ? t("Project saved") : t("Project created"));
      form.reset();
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError && error.code === "project_name_taken") {
        form.setError("name", { type: "server", message: error.message }, { shouldFocus: true });
        return;
      }
      if (!applyServerErrors(error, form.setError, ["name", "description"])) {
        form.setError("root.server", { message: describeError(error, t) });
      }
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        if (!next) form.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <form noValidate onSubmit={form.handleSubmit(submit)} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>{editing ? t("Edit project") : t("New project")}</DialogTitle>
            <DialogDescription>
              {t("A project groups the datasets and analyses of one piece of work.")}
            </DialogDescription>
          </DialogHeader>
          <FormAlert message={errors.root?.server?.message} />
          <FormField label={t("Name")} error={errors.name?.message}>
            {(control) => <Input {...control} {...form.register("name")} autoComplete="off" />}
          </FormField>
          <FormField
            label={t("Description")}
            hint={t("Optional. What question is this project trying to answer?")}
            error={errors.description?.message}
          >
            {(control) => <Textarea {...control} {...form.register("description")} rows={3} />}
          </FormField>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary" disabled={isSubmitting}>
                {t("Cancel")}
              </Button>
            </DialogClose>
            <Button type="submit" loading={isSubmitting}>
              {editing ? t("Save project") : t("Create project")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
