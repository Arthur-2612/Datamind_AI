"use client";

/**
 * Lista de relatórios (ADR-0018): toda análise concluída com relatório, das
 * mais novas às mais antigas, com download direto do PDF.
 */
import { FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TYPE_LABEL } from "@/features/analyses/labels";
import { useProjects } from "@/features/projects/api";

import type { ReportFilters } from "./api";
import { useReports } from "./api";
import { DownloadButton } from "./download-button";
import { useI18n } from "@/i18n";

export const PAGE_SIZE = 50;
export const MAX_ROWS = 200; // maior página que o servidor aceita

export function ReportsView() {
  const { t, fmt } = useI18n();
  const [project, setProject] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const projects = useProjects();

  const filters: ReportFilters = { limit, ...(project ? { project_id: project } : {}) };
  const reports = useReports(filters);

  return (
    <div className="grid gap-8">
      <PageHeader
        title={t("Reports")}
        description={t(
          "The report of every finished analysis. Read it here, or download it as a PDF to share.",
        )}
      />

      <div className="grid max-w-xs gap-1.5">
        <label htmlFor="reports-project" className="text-sm font-medium text-fg">
          {t("Project")}
        </label>
        <Select
          id="reports-project"
          value={project}
          onChange={(event) => {
            setProject(event.target.value);
            setLimit(PAGE_SIZE);
          }}
        >
          <option value="">{t("All projects")}</option>
          {projects.data?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </div>

      {reports.isPending ? (
        <LoadingState label={t("Loading reports")} rows={4} />
      ) : reports.isError ? (
        <ErrorState
          error={reports.error}
          onRetry={() => reports.refetch()}
          retrying={reports.isFetching}
        />
      ) : reports.data.length === 0 ? (
        project ? (
          <EmptyState
            icon={FileText}
            title={t("No reports in this project")}
            description={t("Reports appear when an analysis of one of its datasets finishes.")}
            action={
              <Button variant="secondary" onClick={() => setProject("")}>
                {t("Show all projects")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={FileText}
            title={t("No reports yet")}
            description={t(
              "Run an analysis on a dataset. When it finishes, its report is listed here.",
            )}
            action={
              <Button asChild>
                <Link href="/datasets">{t("Go to datasets")}</Link>
              </Button>
            }
          />
        )
      ) : (
        <div className="grid gap-4">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("Report")}</TableHead>
                <TableHead>{t("Dataset")}</TableHead>
                <TableHead className="text-right">{t("Finished")}</TableHead>
                <TableHead className="w-40 text-right">
                  <span className="sr-only">{t("Download")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reports.data.map((report) => {
                const name = `${t(TYPE_LABEL[report.analysis_type])} report`;
                return (
                  <TableRow key={report.id}>
                    <TableCell className="max-w-80">
                      <Link
                        href={`/reports/${report.id}`}
                        className="block truncate font-medium text-fg hover:text-primary hover:underline"
                      >
                        {name}
                      </Link>
                      {report.question ? (
                        <p className="truncate text-sm text-fg-muted">{report.question}</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-56 text-fg-muted">
                      <span className="block truncate">{report.dataset_name}</span>
                      <span className="block truncate text-sm">{report.project_name}</span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-fg-muted">
                      {fmt.formatDate(report.finished_at ?? report.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <DownloadButton
                        file={{ analysisId: report.id, format: "pdf" }}
                        label={t("PDF")}
                        accessibleLabel={t("PDF of {name} for {dataset_name}", {
                          name,
                          dataset_name: report.dataset_name,
                        })}
                        variant="ghost"
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {reports.data.length >= MAX_ROWS ? (
            <p className="text-sm text-fg-muted">
              {t("Showing the")} {MAX_ROWS}{" "}
              {t("most recent. Pick a project to find older reports.")}
            </p>
          ) : reports.data.length >= limit ? (
            <Button
              variant="secondary"
              className="justify-self-start"
              onClick={() => setLimit(Math.min(limit + PAGE_SIZE, MAX_ROWS))}
              disabled={reports.isFetching}
            >
              {reports.isFetching ? <Spinner /> : null}
              {t("Show more")}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
