export type Severity = "None" | "Low" | "Medium" | "High" | "Critical";
export type ReviewStatus =
  | "Open"
  | "Under Review"
  | "Confirmed Exception"
  | "False Positive"
  | "Resolved";
export type Transaction = {
  transaction_id: string;
  invoice_number: string;
  vendor_id: string;
  vendor_name: string;
  department: string;
  amount: string;
  currency: string;
  invoice_date: string;
  payment_date: string | null;
  approval_status: string;
  approved_by: string | null;
  vendor_status: string;
  supporting_document: string | null;
  initiated_by: string | null;
  risk_score: number;
  severity: Severity;
};
export type Finding = {
  finding_id: string;
  transaction_id: string;
  rule_id: string;
  category: string;
  description: string;
  evidence: Record<string, unknown>;
  severity: Severity;
  risk_score: number;
  policy_reference: string;
  recommended_action: string;
  review_status: ReviewStatus;
  assigned_reviewer: string | null;
  likelihood: number | null;
  impact: number | null;
  created_at: string;
  updated_at: string;
  notes: { id: number; author: string; text: string; created_at: string }[];
};
export type Summary = {
  total_transactions: number;
  total_value: Record<string, string>;
  flagged_transactions: number;
  high_risk_transactions: number;
  duplicate_exposure: Record<string, string>;
  control_pass_rate: number | null;
  control_tests: number;
  not_evaluated: number;
  active_findings: number;
  flagged_value: Record<string, string>;
  review_status_counts: Record<ReviewStatus, number>;
  unresolved_findings: number;
};
export type Charts = {
  severity: { name: Severity; value: number }[];
  trends: {
    month: string;
    transactions: number;
    exceptions: number;
    findings: number;
  }[];
  categories: { name: string; value: number }[];
  departments: {
    name: string;
    currency: string;
    value: number;
    total_value: string;
    flagged_value: string;
    transactions: number;
    flagged_transactions: number;
  }[];
  heatmap: { likelihood: number; impact: number; count: number }[];
  unassessed_findings: number;
  heatmap_basis: string;
};
export type Control = {
  control_id: string;
  title: string;
  business_process: string;
  risk_description: string;
  objective: string;
  description: string;
  control_type: string;
  testing_procedure: string;
  weight: number;
  threshold_minor: number | null;
  currency: string | null;
  policy_reference: string;
  recommended_action: string;
};
export type ControlResult = {
  control_id: string;
  result: string;
  count: number;
};
export type Policy = {
  document_id: string;
  name: string;
  category: string;
  content: string;
  size_bytes: number;
  indexing_status: string;
  indexing_error: string | null;
  chunk_count: number;
  uploaded_at: string;
};
export type Detail = {
  transaction: Transaction;
  findings: Finding[];
  tests: { control_id: string; result: string; reason: string }[];
};
export type WorkspaceData = {
  summary: Summary;
  charts: Charts;
  findings: Finding[];
  controls: Control[];
  results: ControlResult[];
  policies: Policy[];
};
