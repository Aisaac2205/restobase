import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import apiClient from "@/shared/lib/api-client";
import type {
  NotificationSettings,
  NotificationSettingsResponse,
  UpdateNotificationSettingsInput,
} from "../types";

export const NOTIFICATION_SETTINGS_QUERY_KEY = ["notifications", "settings"] as const;

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type NotificationFormState = Required<
  Omit<UpdateNotificationSettingsInput, "digestFrequency">
>;

function toFormState(settings: NotificationSettings): NotificationFormState {
  return {
    enabled: settings.enabled,
    notifyAdmins: settings.notifyAdmins,
    recipients: settings.recipients ?? [],
    onBackupFailed: settings.onBackupFailed,
    onRestoreFailed: settings.onRestoreFailed,
    onRestoreCompleted: settings.onRestoreCompleted,
    onRetentionFailed: settings.onRetentionFailed,
    onHighSeverityAudit: settings.onHighSeverityAudit,
  };
}

function areFormsEqual(a: NotificationFormState, b: NotificationFormState): boolean {
  if (
    a.enabled !== b.enabled ||
    a.notifyAdmins !== b.notifyAdmins ||
    a.onBackupFailed !== b.onBackupFailed ||
    a.onRestoreFailed !== b.onRestoreFailed ||
    a.onRestoreCompleted !== b.onRestoreCompleted ||
    a.onRetentionFailed !== b.onRetentionFailed ||
    a.onHighSeverityAudit !== b.onHighSeverityAudit
  ) {
    return false;
  }
  if (a.recipients.length !== b.recipients.length) return false;
  return a.recipients.every((email, index) => email === b.recipients[index]);
}

export function useNotificationSettings(enabled: boolean) {
  return useQuery({
    queryKey: NOTIFICATION_SETTINGS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiClient.get<NotificationSettingsResponse>(
        "/notifications/settings",
      );
      return response.data;
    },
    enabled,
    staleTime: 60_000,
  });
}

export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateNotificationSettingsInput) => {
      const response = await apiClient.put<NotificationSettingsResponse>(
        "/notifications/settings",
        input,
      );
      return response.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(NOTIFICATION_SETTINGS_QUERY_KEY, data);
    },
  });
}

export function useSendTestEmail() {
  return useMutation({
    mutationFn: async (to?: string) => {
      const response = await apiClient.post<{ id: string; to: string }>(
        "/notifications/test",
        to ? { to } : {},
      );
      return response.data;
    },
  });
}

export function useNotificationSettingsForm(settings: NotificationSettings | undefined) {
  const { t } = useTranslation("settings");
  const updateMutation = useUpdateNotificationSettings();
  const [draft, setDraft] = useState<NotificationFormState | null>(null);
  const [recipientInput, setRecipientInput] = useState("");

  const savedForm = settings ? toFormState(settings) : null;
  const form = draft ?? savedForm;
  const isDirty = Boolean(form && savedForm && !areFormsEqual(form, savedForm));
  const canSave = isDirty && !updateMutation.isPending;

  const updateForm = (updater: (prev: NotificationFormState) => NotificationFormState) => {
    if (!savedForm) return;
    setDraft((prev) => updater(prev ?? savedForm));
  };

  const addRecipient = () => {
    const email = recipientInput.trim().toLowerCase();
    if (!email || !form) return;
    if (!SIMPLE_EMAIL_REGEX.test(email)) {
      toast.error(t("notifications.invalidEmail"));
      return;
    }
    if (!form.recipients.includes(email)) {
      updateForm((prev) => ({ ...prev, recipients: [...prev.recipients, email] }));
    }
    setRecipientInput("");
  };

  const removeRecipient = (email: string) => {
    updateForm((prev) => ({
      ...prev,
      recipients: prev.recipients.filter((item) => item !== email),
    }));
  };

  const save = async () => {
    if (!form || !canSave) return;
    try {
      await updateMutation.mutateAsync(form);
      setDraft(null);
      toast.success(t("notifications.saved"));
    } catch {
      toast.error(t("notifications.saveError"));
    }
  };

  return {
    form,
    isDirty,
    canSave,
    isSaving: updateMutation.isPending,
    recipientInput,
    setRecipientInput,
    updateForm,
    addRecipient,
    removeRecipient,
    save,
  };
}

export function useTestEmailForm(defaultEmail: string) {
  const { t } = useTranslation("settings");
  const testEmailMutation = useSendTestEmail();
  const [recipient, setRecipient] = useState(defaultEmail);

  const sendTest = async (event: React.FormEvent) => {
    event.preventDefault();
    const target = recipient.trim();
    if (target && !SIMPLE_EMAIL_REGEX.test(target)) {
      toast.error(t("notifications.invalidEmail"));
      return;
    }
    try {
      const result = await testEmailMutation.mutateAsync(target || undefined);
      toast.success(t("notifications.testSent", { email: result.to }));
    } catch {
      toast.error(t("notifications.testError"));
    }
  };

  return {
    recipient,
    setRecipient,
    isSending: testEmailMutation.isPending,
    sendTest,
  };
}
