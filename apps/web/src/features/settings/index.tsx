import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bell, User } from "lucide-react";
import { PageHeader } from "@/shared/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { usePermissions } from "@/shared/hooks/usePermissions";
import { ProfileTab } from "./components/ProfileTab";
import { NotificationsTab } from "./components/NotificationsTab";

export default function SettingsPage() {
  const { t } = useTranslation("settings");
  const { can } = usePermissions();
  const [searchParams, setSearchParams] = useSearchParams();

  const canManageNotifications = can("notifications");
  const requestedTab = searchParams.get("tab");
  const activeTab =
    requestedTab === "notifications" && canManageNotifications
      ? "notifications"
      : "profile";

  const handleTabChange = (nextTab: string) => {
    setSearchParams(nextTab === "profile" ? {} : { tab: nextTab }, { replace: true });
  };

  return (
    <div className="min-w-0 space-y-6 p-4 sm:space-y-8 sm:p-6 lg:p-8">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="min-w-0 space-y-6">
        <TabsList
          className={
            canManageNotifications
              ? "grid h-auto w-full grid-cols-2 sm:inline-flex sm:h-9 sm:w-fit"
              : "w-fit"
          }
        >
          <TabsTrigger value="profile" className="gap-1.5 py-1.5 sm:py-1 cursor-pointer">
            <User className="size-3.5" aria-hidden="true" />
            {t("tabs.profile")}
          </TabsTrigger>
          {canManageNotifications && (
            <TabsTrigger value="notifications" className="gap-1.5 py-1.5 sm:py-1 cursor-pointer">
              <Bell className="size-3.5" aria-hidden="true" />
              {t("tabs.notifications")}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="profile" className="mt-0">
          <ProfileTab />
        </TabsContent>

        {canManageNotifications && (
          <TabsContent value="notifications" className="mt-0">
            <NotificationsTab />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
