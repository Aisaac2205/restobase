import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight, LogOut, Settings, X } from "lucide-react";
import type { AuthUser } from "../hooks/useAuth";
import { lazyRoutes } from "@/shared/lib/lazy-routes";
import {
  SECTION_GROUP_ORDER,
  type AppSection,
  type SectionGroup,
} from "@/shared/lib/sections";
import { cn } from "@/shared/lib/cn";

const GROUP_LABEL_KEY: Partial<Record<SectionGroup, string>> = {
  operations: "nav.group.operations",
  admin: "nav.group.admin",
};

interface MobileSidebarProps {
  user: AuthUser | null;
  sections: readonly AppSection[];
  onLogout: () => Promise<void>;
  onClose: () => void;
}

export function MobileSidebar({
  user,
  sections,
  onLogout,
  onClose,
}: MobileSidebarProps) {
  const { t } = useTranslation("common");

  const groupedSections = SECTION_GROUP_ORDER.map((group) => ({
    group,
    labelKey: GROUP_LABEL_KEY[group],
    items: sections
      .filter((section) => section.group === group)
      .map(({ path, icon, routeKey, end, labelKey }) => ({
        path,
        icon,
        routeKey,
        end,
        label: t(labelKey),
      })),
  })).filter(({ items }) => items.length > 0);

  const roleLabel = user
    ? t(`role.${user.role}`, { defaultValue: user.role })
    : "";

  return (
    <div className="flex h-full w-full flex-col bg-sidebar text-sidebar-text pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
      {/* Top navigation bar: circular close button + centered brand */}
      <div className="flex h-16 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="flex size-10 items-center justify-center rounded-full border border-border/60 bg-card text-card-foreground shadow-xs transition-transform duration-150 ease-out active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-indicator cursor-pointer"
        >
          <X className="size-4.5" aria-hidden="true" />
        </button>

        <img
          src="/logo.svg"
          alt="Restobase"
          className="h-5 w-auto object-contain invert dark:invert-0"
        />

        <div className="size-10" aria-hidden="true" />
      </div>

      {/* Scrollable grouped cards */}
      <nav
        aria-label="Mobile navigation"
        className="flex-1 overflow-y-auto px-4 pt-2 pb-6 space-y-5"
      >
        {user && (
          <div className="overflow-hidden rounded-2xl border border-border/50 bg-card shadow-xs">
            <div className="flex items-center gap-3.5 px-4 py-3.5">
              {user.image ? (
                <img
                  src={user.image}
                  alt={user.name ?? user.email}
                  className="size-10 shrink-0 rounded-full object-cover shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                />
              ) : (
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#bfe70a] text-sm font-bold text-black shadow-xs ring-1 ring-black/10 dark:ring-[#bfe70a]/30 select-none">
                  {user.name
                    ? user.name.slice(0, 2).toUpperCase()
                    : user.email.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold leading-tight text-card-foreground">
                  {user.name ?? user.email}
                </div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                  {user.email} · {roleLabel}
                </div>
              </div>
            </div>

            <div className="border-t border-border/50">
              <NavLink
                to="/settings"
                onMouseEnter={() => void lazyRoutes.settings()}
                onFocus={() => void lazyRoutes.settings()}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    "flex min-h-[48px] w-full items-center gap-3.5 px-4 py-3 text-[15px] font-medium transition-colors active:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-indicator",
                    isActive
                      ? "bg-sidebar-active/70 font-semibold text-card-foreground"
                      : "text-card-foreground/85 hover:bg-muted/50",
                  )
                }
              >
                <Settings
                  className="size-5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="flex-1 truncate">{t("nav.settings")}</span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground/50"
                  aria-hidden="true"
                />
              </NavLink>
            </div>
          </div>
        )}

        {groupedSections.map(({ group, labelKey, items }) => (
          <div key={group}>
            {labelKey && (
              <div className="px-3 pb-1.5 text-xs font-medium text-sidebar-text/60 select-none">
                {t(labelKey)}
              </div>
            )}
            <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/50 bg-card shadow-xs">
              {items.map(({ path, label, icon: Icon, routeKey, end }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={end}
                  onMouseEnter={() => void lazyRoutes[routeKey]()}
                  onFocus={() => void lazyRoutes[routeKey]()}
                  onClick={onClose}
                  className={({ isActive }) =>
                    cn(
                      "flex min-h-[52px] w-full items-center gap-3.5 px-4 py-3 text-[15px] font-medium transition-colors active:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-indicator",
                      isActive
                        ? "bg-sidebar-active/70 font-semibold text-card-foreground"
                        : "text-card-foreground/85 hover:bg-muted/50",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          "size-5 shrink-0",
                          isActive
                            ? "text-card-foreground"
                            : "text-muted-foreground",
                        )}
                        aria-hidden="true"
                      />
                      <span className="flex-1 truncate">{label}</span>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground/50"
                        aria-hidden="true"
                      />
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}

        {user && (
          <div className="overflow-hidden rounded-2xl border border-border/50 bg-card shadow-xs">
            <button
              type="button"
              onClick={() => {
                onClose();
                void onLogout();
              }}
              className="flex min-h-[52px] w-full items-center gap-3.5 px-4 py-3 text-[15px] font-medium text-error transition-colors hover:bg-error-bg/60 active:bg-error-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-error cursor-pointer"
            >
              <LogOut className="size-5 shrink-0" aria-hidden="true" />
              <span className="flex-1 text-left">{t("action.logout")}</span>
            </button>
          </div>
        )}
      </nav>
    </div>
  );
}
