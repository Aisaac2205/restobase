import { useAuth } from "@/shared/hooks/useAuth";
import { ProfileDetailsCard } from "./ProfileDetailsCard";
import { PasswordCard } from "./PasswordCard";
import { ActiveSessionsCard } from "./ActiveSessionsCard";

export function ProfileTab() {
  const { user, sessionId } = useAuth();

  if (!user) return null;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <ProfileDetailsCard user={user} />
      <PasswordCard />
      <ActiveSessionsCard userId={user.id} sessionId={sessionId} />
    </div>
  );
}
