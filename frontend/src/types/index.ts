export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  picture?: string | null;
  auth_mode: 'firebase' | 'local_dev';
}

export interface UserProfile {
  id: string;
  user_id: string;
  email: string;
  name: string;
  picture?: string;
  role?: string;
  organization?: string;
  timezone?: string;
  onboarding_completed?: boolean;
  auth_mode?: string;
}

export interface UserPreferences {
  meeting_reminders: boolean;
  task_reminders: boolean;
  email_digests: boolean;
  auto_extract_memory: boolean;
  default_meeting_duration: number;
  default_tone: string;
  theme: 'light' | 'warm';
}

export interface MemoryStatus {
  provider: 'hindsight' | 'local_dev_fallback';
  live_hindsight: boolean;
  configured: boolean;
  sdk_installed?: boolean;
  base_url?: string | null;
  bank_id?: string | null;
  last_error?: string | null;
  label: string;
}

export interface MemoryRecord {
  id: string;
  content: string;
  category:
    | 'fact'
    | 'decision'
    | 'commitment'
    | 'concern'
    | 'requirement'
    | 'preference'
    | 'participant'
    | 'unresolved'
    | 'topic'
    | 'context'
    | string;
  confidence: 'confirmed' | 'inferred';
  source_type: 'manual' | 'meeting' | 'session' | 'document' | 'hindsight' | string;
  source_id?: string | null;
  source_label?: string;
  participant_ids?: string[];
  participant_names?: string[];
  tags?: string[];
  provider?: string;
  live_hindsight?: boolean;
  score?: number;
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  meeting_id?: string | null;
  participant_ids?: string[];
  pinned?: boolean;
  message_count: number;
  last_message_preview?: string;
  created_at: string;
  updated_at: string;
}

export interface RetrievedMemoryRef {
  id: string;
  content: string;
  category: string;
  confidence: 'confirmed' | 'inferred' | string;
  source_type?: string;
  source_id?: string | null;
  source_label?: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  used_llm?: boolean;
  retrieved_memory_ids?: string[];
  retrieved_memories?: RetrievedMemoryRef[];
  created_at: string;
}

export interface TalkingPointItem {
  id: string;
  text: string;
  completed: boolean;
  priority: number;
}

export interface AgendaItem {
  topic: string;
  duration_minutes: number;
  talking_points: string[];
  owner?: string;
}

export interface MeetingSummary {
  id: string;
  meeting_id: string;
  summary: string;
  key_points: string[];
  decisions: string[];
  concerns: string[];
  timelines?: string[];
  questions: string[];
  follow_up_suggestions: string[];
  provider?: string;
  used_llm?: boolean;
  note?: string;
  created_at: string;
}

export interface Meeting {
  id: string;
  title: string;
  description?: string;
  scheduled_at: string;
  duration_minutes: number;
  location?: string;
  meeting_link?: string;
  participant_ids: string[];
  participant_names: string[];
  notes?: string;
  tags: string[];
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  talking_points: TalkingPointItem[];
  agenda: AgendaItem[];
  summary?: MeetingSummary | null;
  is_upcoming?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Participant {
  id: string;
  name: string;
  email?: string;
  role?: string;
  organization?: string;
  concerns: string[];
  preferences: string[];
  notes?: string;
  meeting_count?: number;
  open_commitments?: number;
  updated_at?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  owner?: string;
  meeting_id?: string | null;
  session_id?: string | null;
  participant_id?: string | null;
  due_date?: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'completed' | 'missed';
  source_type: 'manual' | 'meeting' | 'chat';
  is_overdue?: boolean;
  created_at: string;
  updated_at: string;
}

export interface UploadedFileDoc {
  id: string;
  meeting_id?: string;
  kind: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  storage_mode: string;
  transcribed?: boolean;
  transcription_error?: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  type: string;
  read: boolean;
  link?: string;
  created_at: string;
}

export interface IntegrationStatus {
  environment: string;
  auth_mode: string;
  database: { mode: string; firebase_configured: boolean; label: string; error?: string | null };
  storage: { mode: string; label: string };
  llm: { provider: string; configured: boolean; model?: string | null; label: string };
  transcription: { configured: boolean; provider: string; label: string };
  memory: MemoryStatus;
  calendar: {
    configured: boolean;
    connected: boolean;
    synced_email?: string | null;
    last_synced_at?: string | null;
    last_error?: string | null;
    label: string;
  };
}

export interface MeetingBrief {
  executive_brief: string;
  previous_recap: string;
  participant_context: { name: string; role: string; context: string; key_concerns: string[] }[];
  pending_commitments: string[];
  important_concerns: string[];
  meeting_objectives: string[];
  suggested_questions: string[];
  talking_points: string[];
  preparation_recommendations: string[];
  objections: { objection: string; why_raised: string; suggested_response: string; historical_context: string }[];
  agenda: AgendaItem[];
  provider?: string;
  used_llm?: boolean;
  note?: string;
}

export interface InsightItem {
  id: string;
  type: string;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'alert';
  evidence: { label: string; date: string; source_type: string; source_id: string }[];
}
