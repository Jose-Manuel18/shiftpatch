// The "Export CSV" link: the export route with the list's own search, sort, date window and scope (a record page's nurse or agency) (README, "CSV export"). The
// file holds every matching row, so `limit` and `offset` are left out. The status filter is not sent: timesheets have none.

import { buildUrl } from "./api";

export type ExportFilters = { q?: string; sort?: string; from?: string; to?: string; nurseId?: string; agencyId?: string };

export function exportHref(path: string, filters: ExportFilters): string {
  return buildUrl(path, { q: filters.q?.trim(), sort: filters.sort, from: filters.from, to: filters.to, nurseId: filters.nurseId, agencyId: filters.agencyId });
}
