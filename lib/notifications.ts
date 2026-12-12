export type NotificationRow = {
  id: string;
  // Mirrors notifications_kind_check in the database. 'bond_due' is the
  // admin's own reminder that an istiqraz coupon / nominal is due.
  kind:
    | "match"
    | "settled"
    | "payment_due"
    | "debt_notice"
    | "announcement"
    | "personal_debt"
    | "bond_due";
  trade_id: string | null;
  title: string;
  body: string;
  read: boolean;
  created_at: string;
};
