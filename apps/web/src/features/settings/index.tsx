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
    <div className="space-y-8 p-4 sm:p-6 lg:p-8">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
        <TabsList>
          <TabsTrigger value="profile" className="gap-1.5 cursor-pointer">
            <User className="size-3.5" aria-hidden="true" />
            {t("tabs.profile")}
          </TabsTrigger>
          {canManageNotifications && (
            <TabsTrigger value="notifications" className="gap-1.5 cursor-pointer">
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
