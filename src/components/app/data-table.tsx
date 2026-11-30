"use client";

import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

export type Column<T> = {
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
  /** Hide this column on phones to avoid sideways scrolling. */
  hideOnMobile?: boolean;
};

/**
 * The one table style used across the app. Keep to at most 6 columns;
 * click a row to open details in a side panel.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  empty,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: React.ReactNode;
}) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className="w-full">
      <table className="w-full table-fixed text-left text-sm">
        <thead>
          <tr className="border-b bg-muted/60 text-xs tracking-wide text-muted-foreground uppercase">
            {columns.map((c) => (
              <th
                key={c.header}
                className={cn("px-4 py-3 font-medium", c.hideOnMobile && "hidden md:table-cell", c.className)}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                "border-b last:border-0",
                onRowClick && "cursor-pointer transition-colors hover:bg-accent/50",
              )}
            >
              {columns.map((c) => (
                <td
                  key={c.header}
                  className={cn(
                    "px-4 py-3.5 align-middle break-words text-foreground",
                    c.hideOnMobile && "hidden md:table-cell",
                    c.className,
                  )}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Search box + filters row that sits above every table. */
export function TableToolbar({
  search,
  onSearch,
  placeholder = "Search…",
  children,
}: {
  search: string;
  onSearch: (v: string) => void;
  placeholder?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center">
      <div className="relative w-full md:max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder}
          className="pl-9"
          aria-label="Search"
        />
      </div>
      {children && <div className="flex flex-wrap gap-2 md:ml-auto">{children}</div>}
    </div>
  );
}
