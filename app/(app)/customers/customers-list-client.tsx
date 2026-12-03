"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { Customer } from "@/lib/supabase/types";

export function CustomersListClient({ customers }: { customers: Customer[] }) {
  const t = useTranslations();
  const [search, setSearch] = useState("");

  const filtered = useMemo(
    () => customers.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase())),
    [customers, search],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder={t("navigationGeneral.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <Button asChild className="ml-auto">
          <Link href="/customers/new">{t("menuSeller.addCustomer")}</Link>
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={t("messagesAndValidation.noCustomersYet")} actionLabel={t("menuSeller.addCustomer")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.customer")}</TableHead>
              <TableHead>{t("formLabels.phone")}</TableHead>
              <TableHead>{t("formLabels.townLocation")}</TableHead>
              <TableHead>{t("statusLabels.active")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((customer) => (
              <TableRow key={customer.id}>
                <TableCell>{customer.name}</TableCell>
                <TableCell>{customer.phone ?? "—"}</TableCell>
                <TableCell>{customer.town ?? "—"}</TableCell>
                <TableCell>
                  <Badge status={customer.active ? "approved" : "neutral"}>
                    {customer.active ? t("statusLabels.active") : t("statusLabels.inactive")}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/customers/${customer.id}`} className="text-primary underline-offset-4 hover:underline">
                    {t("buttonsAndActions.viewDetails")}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
