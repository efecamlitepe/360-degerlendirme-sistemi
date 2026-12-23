// "Yetkinlikler" page (Efe, 21 Ara): filter card and "Yetkinlik listesi" table.
// Server component; the same building blocks as the question bank (PageHeader,
// Card, Table, SoftGetForm, Badge). No new colors.
import Link from "next/link";
import { Plus, SearchX, Target } from "lucide-react";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/ui-kit/page-header";
import { ROW_ACTION, ROW_LINK_ROW, RowLink } from "@/components/ui-kit/row-link";
import { SoftGetForm } from "@/components/ui-kit/soft-get-form";
import { selectClassName } from "@/features/period/form-styles";

import type { CompetencyListPage } from "./competencies";
import { ActiveToggleButton, DeleteCompetencyButton } from "./competency-actions";
import { competencyDetailPath, COMPETENCIES_PATH, NEW_COMPETENCY_PATH } from "./paths";
import {
  COMPETENCY_FILTER_PARAMS,
  COMPETENCY_STATUS_FILTER_LABELS,
  COMPETENCY_STATUS_FILTERS,
  DEFAULT_COMPETENCY_FILTER,
  statusParamValue,
} from "./schemas";

export const COMPETENCIES_PAGE_TEXT = {
  title: "Yetkinlikler",
  description:
    "Program ekibi ölçülecek yetkinlikleri bir defa tanımlar. Sorular, puanlama ve gelişim raporları bu ortak kaynağı kullanır.",
  footerNote:
    "Yetkinlikler sprintten bağımsızdır. Bir yetkinlik, birden fazla değerlendirme türündeki soruyla ölçülebilir.",
} as const;

export function CompetenciesPageHeader({ canCreate = false }: { canCreate?: boolean }) {
  return (
    <PageHeader
      title={COMPETENCIES_PAGE_TEXT.title}
      description={COMPETENCIES_PAGE_TEXT.description}
      actions={
        canCreate ? (
          <Link href={NEW_COMPETENCY_PATH} className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Yeni yetkinlik
          </Link>
        ) : undefined
      }
    />
  );
}

export function CompetencyList({ page }: { page: CompetencyListPage }) {
  const { filter, items, activeCount, canCreate, canEdit = false, canDelete = false, canDeleteQuestions = false } = page;
  const isFiltered = filter.query !== "" || filter.status !== DEFAULT_COMPETENCY_FILTER.status;

  return (
    <div className="flex flex-col gap-6">
      <CompetenciesPageHeader canCreate={canCreate} />

      <Card>
        <CardContent>
          <SoftGetForm
            key={`${filter.query}|${filter.status}`}
            action={COMPETENCIES_PATH}
            role="search"
            aria-label="Yetkinlik filtresi"
            className="flex flex-wrap items-end gap-3"
          >
            <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-sm font-medium">
              Yetkinlik ara
              <Input
                type="search"
                name={COMPETENCY_FILTER_PARAMS.query}
                defaultValue={filter.query}
                placeholder="Ad veya kod ile ara"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Durum
              <select
                name={COMPETENCY_FILTER_PARAMS.status}
                defaultValue={statusParamValue(filter.status)}
                className={cn(selectClassName, "w-auto")}
              >
                {COMPETENCY_STATUS_FILTERS.map((status) => (
                  <option key={status} value={statusParamValue(status)}>
                    {COMPETENCY_STATUS_FILTER_LABELS[status]}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonVariants({ variant: "outline" })}>
              Uygula
            </button>
            {isFiltered && (
              <Link href={COMPETENCIES_PATH} className={buttonVariants({ variant: "ghost" })}>
                Filtreleri temizle
              </Link>
            )}
          </SoftGetForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Yetkinlik listesi</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {items.length === 0 ? (
            <EmptyState
              icon={isFiltered ? <SearchX /> : <Target />}
              title={isFiltered ? "Bu filtreye uyan yetkinlik yok" : "Henüz yetkinlik yok"}
              description={
                isFiltered
                  ? "Başka bir ad, kod ya da durum dene."
                  : "Yeni yetkinlik ile ölçülecek ilk yetkinliği tanımla."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Kod</TableHead>
                    <TableHead>Yetkinlik adı</TableHead>
                    <TableHead className="w-[40%]">Açıklama</TableHead>
                    <TableHead className="text-right">Bağlı soru</TableHead>
                    <TableHead>Durum</TableHead>
                    <TableHead>
                      <span className="sr-only">İşlem</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    // Efe (23 Ara): the whole row opens the competency; no "Detay →".
                    <TableRow key={item.id} className={ROW_LINK_ROW}>
                      <TableCell className="font-medium tabular-nums">{item.code}</TableCell>
                      <TableCell className="font-medium">
                        <RowLink href={competencyDetailPath(item.id)} aria-label={`${item.name} detayı`}>
                          {item.name}
                        </RowLink>
                      </TableCell>
                      <TableCell className="whitespace-normal text-[var(--text-secondary)]">
                        {item.description || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{item.questionCount}</TableCell>
                      <TableCell>
                        <Badge variant={item.isActive ? "success" : "neutral"}>
                          {item.isActive ? "Aktif" : "Pasif"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className={cn(ROW_ACTION, "flex items-center justify-end gap-1")}>
                        {canEdit && <ActiveToggleButton competency={item} isActive={item.isActive} />}
                        {canDelete && (
                          <DeleteCompetencyButton
                            competency={item}
                            canDeleteQuestions={canDeleteQuestions}
                            canEdit={canEdit}
                          />
                        )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="text-sm text-[var(--text-secondary)]">
            <span className="tabular-nums">{activeCount}</span> aktif yetkinlik • {COMPETENCIES_PAGE_TEXT.footerNote}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
