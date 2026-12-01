"use client";

// F20: the last section of the admin page: every person who signs in, a page at a time (10,000 nurses and 10,000 agencies is
// still one page of 5 rows with a count). The role filter with its numbers, the search (name, id or email) and the paging all run
// on the server (`GET /api/directory?browse=1`, admin only). A name opens the nurse's or the agency's page.

import { api } from "@/lib/client/api";
import { parsePeople, type Person } from "@/lib/client/directory";
import { parseCounts } from "@/lib/client/fetch-list";
import { kindOfPerson } from "@/lib/client/links";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { usePageSync } from "@/components/list/sync";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { RecordLink } from "@/components/shifts/record-link";
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "./table-frame";

const ROLES = ["nurse", "agency", "admin"] as const;
const ROLE_LABELS: Record<(typeof ROLES)[number], string> = { nurse: "nurses", agency: "agencies", admin: "admins" };

export const PEOPLE_LIST: ListConfig = { prefix: "people", filterParam: "role", filters: ROLES, defaultRows: 5 };

export function PeopleSection() {
  const { state, href, go } = useListUrl(PEOPLE_LIST);
  const { tick } = usePageSync();

  const query = { ...toApiQuery(state, PEOPLE_LIST), browse: 1, includeCounts: 1 };
  const list = useListData<Person>({
    queryKey: JSON.stringify(query),
    refreshKey: tick,
    load: async (signal) => {
      const { data, total } = await api.get("/api/directory", query, { signal });
      const rows = parsePeople(data);
      return { rows, total: total ?? rows.length, counts: parseCounts(data) };
    },
  });
  useClampPage(list, state, go);
  const counts = list.counts;
  const noun = state.filter === ALL ? "people" : ROLE_LABELS[state.filter as (typeof ROLES)[number]] ?? "people";

  return (
    <Section id="people" title="People" hint="Every nurse, agency and admin who signs in, by name. A name opens their page.">
      <ListBar label="People" filters={Number(state.filter !== ALL)}>
        <StatusFilter
          label="Filter people by role"
          current={state.filter}
          href={(filter) => href({ filter })}
          items={[{ value: ALL, label: "all", count: counts?.[ALL] }, ...ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role], count: counts?.[role] }))]}
        />
        <SearchField name="people.q" label="Search people" placeholder="Search name, id or email" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} />
        <Pager state={state} total={list.total} label="people" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-fit">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Role</th>
              <th scope="col">Id</th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((person) => {
              const kind = kindOfPerson(person.role);
              return (
                <tr key={person.id}>
                  <td className="strong">
                    {kind ? (
                      <RecordLink kind={kind} id={person.id}>
                        {person.name}
                      </RecordLink>
                    ) : (
                      person.name
                    )}
                  </td>
                  <td>
                    <Tag>{person.role}</Tag>
                  </td>
                  <td className="m">{person.id}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableFrame>
      <ListBody
        data={list}
        subject="people"
        noun={noun}
        q={state.q}
        searchHint="Search finds a name, an id or an email."
        filtered={state.filter !== ALL}
        empty={{ title: "Nobody yet.", text: "Nurses, agencies and admins show here once they have an account." }}
        skeleton={<SkeletonRows widths={[10, 4, 6]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
