export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_quick_add_rate_limits: {
        Row: {
          request_count: number
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          request_count?: number
          user_id: string
          window_start: string
        }
        Update: {
          request_count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      browser_push_subscriptions: {
        Row: {
          auth_key: string
          endpoint: string
          last_sent: string | null
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_key: string
          endpoint: string
          last_sent?: string | null
          p256dh: string
          user_id?: string
        }
        Update: {
          auth_key?: string
          endpoint?: string
          last_sent?: string | null
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      canvas_connections: {
        Row: {
          attempted_at: string
          encrypted_token: string | null
          fetched_at: string
          lease_id: string | null
          lease_until: string | null
          next_refresh_at: string
          origin: string
          snapshot: NonNullable<Json>
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          encrypted_token?: string | null
          fetched_at: string
          lease_id?: string | null
          lease_until?: string | null
          next_refresh_at: string
          origin: string
          snapshot: NonNullable<Json>
          state?: string
          user_id: string
        }
        Update: {
          attempted_at?: string
          encrypted_token?: string | null
          fetched_at?: string
          lease_id?: string | null
          lease_until?: string | null
          next_refresh_at?: string
          origin?: string
          snapshot?: NonNullable<Json>
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      canvas_preview_rate_limits: {
        Row: {
          request_count: number
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          request_count: number
          user_id: string
          window_start: string
        }
        Update: {
          request_count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      capture_inbox: {
        Row: {
          created_at: string
          id: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          text: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          text?: string
          user_id?: string
        }
        Relationships: []
      }
      courses: {
        Row: {
          aliases: string[]
          archived: boolean
          canvas_ref: string | null
          code: string | null
          color: string
          created_at: string
          icon: string
          id: string
          last_accessed_at: string | null
          name: string
          notes: string | null
          schedule: NonNullable<Json>
          semester: string | null
          teacher: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          archived?: boolean
          canvas_ref?: string | null
          code?: string | null
          color?: string
          created_at?: string
          icon?: string
          id?: string
          last_accessed_at?: string | null
          name: string
          notes?: string | null
          schedule?: NonNullable<Json>
          semester?: string | null
          teacher?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          aliases?: string[]
          archived?: boolean
          canvas_ref?: string | null
          code?: string | null
          color?: string
          created_at?: string
          icon?: string
          id?: string
          last_accessed_at?: string | null
          name?: string
          notes?: string | null
          schedule?: NonNullable<Json>
          semester?: string | null
          teacher?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      feedback_submissions: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          title: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description: string
          id: string
          title: string
          user_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          title?: string
          user_id?: string | null
        }
        Relationships: []
      }
      focus_sessions: {
        Row: {
          completed: boolean
          course_id: string | null
          created_at: string
          duration_seconds: number
          ended_at: string | null
          id: string
          kind: string
          planned_seconds: number
          started_at: string
          task_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          course_id?: string | null
          created_at?: string
          duration_seconds?: number
          ended_at?: string | null
          id?: string
          kind?: string
          planned_seconds: number
          started_at?: string
          task_id?: string | null
          user_id: string
        }
        Update: {
          completed?: boolean
          course_id?: string | null
          created_at?: string
          duration_seconds?: number
          ended_at?: string | null
          id?: string
          kind?: string
          planned_seconds?: number
          started_at?: string
          task_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "focus_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "focus_sessions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      library_entries: {
        Row: {
          course_id: string | null
          created_at: string
          file_name: string | null
          file_path: string | null
          id: string
          notes: string
          title: string
          url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          notes?: string
          title: string
          url?: string | null
          user_id?: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          notes?: string
          title?: string
          url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_entries_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          created_at: string
          done: boolean
          due_at: string | null
          id: string
          position: number
          project_id: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          due_at?: string | null
          id?: string
          position?: number
          project_id: string
          title: string
          user_id?: string
        }
        Update: {
          created_at?: string
          done?: boolean
          due_at?: string | null
          id?: string
          position?: number
          project_id?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_log: {
        Row: {
          channel: string
          dedupe_key: string
          kind: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          dedupe_key: string
          kind: string
          sent_at?: string
          user_id: string
        }
        Update: {
          channel?: string
          dedupe_key?: string
          kind?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          digest_enabled: boolean
          digest_hour: number
          due_enabled: boolean
          email_fallback: boolean
          planned_enabled: boolean
          planned_hour: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          digest_enabled?: boolean
          digest_hour?: number
          due_enabled?: boolean
          email_fallback?: boolean
          planned_enabled?: boolean
          planned_hour?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          digest_enabled?: boolean
          digest_hour?: number
          due_enabled?: boolean
          email_fallback?: boolean
          planned_enabled?: boolean
          planned_hour?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          appearance: Json | null
          created_at: string
          dashboard_widgets: NonNullable<Json>
          default_duration_minutes: number
          default_priority: string
          default_task_view: string
          display_name: string | null
          focus_minutes: number
          id: string
          long_break_every: number
          long_break_minutes: number
          school: string | null
          short_break_minutes: number
          theme: string
          timezone: string
          updated_at: string
          week_starts_on: number
        }
        ComputedFields: never
        Insert: {
          appearance?: Json | null
          created_at?: string
          dashboard_widgets?: NonNullable<Json>
          default_duration_minutes?: number
          default_priority?: string
          default_task_view?: string
          display_name?: string | null
          focus_minutes?: number
          id: string
          long_break_every?: number
          long_break_minutes?: number
          school?: string | null
          short_break_minutes?: number
          theme?: string
          timezone?: string
          updated_at?: string
          week_starts_on?: number
        }
        Update: {
          appearance?: Json | null
          created_at?: string
          dashboard_widgets?: NonNullable<Json>
          default_duration_minutes?: number
          default_priority?: string
          default_task_view?: string
          display_name?: string | null
          focus_minutes?: number
          id?: string
          long_break_every?: number
          long_break_minutes?: number
          school?: string | null
          short_break_minutes?: number
          theme?: string
          timezone?: string
          updated_at?: string
          week_starts_on?: number
        }
        Relationships: []
      }
      projects: {
        Row: {
          course_id: string | null
          created_at: string
          description: string | null
          due_at: string | null
          id: string
          name: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          description?: string | null
          due_at?: string | null
          id?: string
          name: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          description?: string | null
          due_at?: string | null
          id?: string
          name?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      study_items: {
        Row: {
          author_id: string | null
          created_at: string
          done: boolean
          due_date: string | null
          id: string
          kind: string
          space_id: string
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          kind: string
          space_id: string
          title: string
          url?: string | null
        }
        Update: {
          author_id?: string | null
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          kind?: string
          space_id?: string
          title?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "study_items_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "study_spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      study_space_invites: {
        Row: {
          code: string
          expires_at: string
          space_id: string
        }
        ComputedFields: never
        Insert: {
          code?: string
          expires_at?: string
          space_id: string
        }
        Update: {
          code?: string
          expires_at?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_space_invites_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "study_spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      study_space_members: {
        Row: {
          space_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          space_id: string
          user_id: string
        }
        Update: {
          space_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_space_members_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "study_spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      study_spaces: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          title?: string
        }
        Relationships: []
      }
      subtasks: {
        Row: {
          created_at: string
          done: boolean
          id: string
          position: number
          task_id: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          id?: string
          position?: number
          task_id: string
          title: string
          user_id?: string
        }
        Update: {
          created_at?: string
          done?: boolean
          id?: string
          position?: number
          task_id?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subtasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          canvas_ref: string | null
          completed_at: string | null
          course_id: string | null
          created_at: string
          description: string | null
          due_at: string | null
          estimated_minutes: number | null
          id: string
          milestone_id: string | null
          planned_date: string | null
          priority: string
          project_id: string | null
          recurrence: string
          recurrence_days: number[] | null
          recurrence_end: string | null
          recurrence_interval: number
          recurrence_parent_id: string | null
          status: string
          tags: string[]
          task_type: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canvas_ref?: string | null
          completed_at?: string | null
          course_id?: string | null
          created_at?: string
          description?: string | null
          due_at?: string | null
          estimated_minutes?: number | null
          id?: string
          milestone_id?: string | null
          planned_date?: string | null
          priority?: string
          project_id?: string | null
          recurrence?: string
          recurrence_days?: number[] | null
          recurrence_end?: string | null
          recurrence_interval?: number
          recurrence_parent_id?: string | null
          status?: string
          tags?: string[]
          task_type?: string
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          canvas_ref?: string | null
          completed_at?: string | null
          course_id?: string | null
          created_at?: string
          description?: string | null
          due_at?: string | null
          estimated_minutes?: number | null
          id?: string
          milestone_id?: string | null
          planned_date?: string | null
          priority?: string
          project_id?: string | null
          recurrence?: string
          recurrence_days?: number[] | null
          recurrence_end?: string | null
          recurrence_interval?: number
          recurrence_parent_id?: string | null
          status?: string
          tags?: string[]
          task_type?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_ai_quick_add_quota: {
        Args: { p_limit?: number; p_user_id: string; p_window_start: string }
        Returns: boolean
      }
      pace_claim_canvas_refresh: {
        Args: { p_origin: string; p_user_id?: string }
        Returns: {
          encrypted_token: string
          lease_id: string
          user_id: string
        }[]
      }
      pace_claim_reminder: {
        Args: { p_user: string; p_key: string; p_channel: string; p_kind: string }
        Returns: boolean
      }
      pace_consume_canvas_job: { Args: { p_ticket: string }; Returns: boolean }
      pace_consume_canvas_quota: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      pace_create_space: { Args: { p_title: string }; Returns: string }
      pace_edit_study_item: {
        Args: { p_due: string; p_item: string; p_title: string; p_url: string }
        Returns: undefined
      }
      pace_import_canvas_course: {
        Args: {
          p_assignments: Json
          p_course: Json
          p_existing_course?: string
          p_source: string
        }
        Returns: number
      }
      pace_invite_to_space: { Args: { p_space: string }; Returns: string }
      pace_is_space_member: { Args: { p_space: string }; Returns: boolean }
      pace_join_space: { Args: { p_code: string }; Returns: string }
      pace_leave_space: { Args: { p_space: string }; Returns: undefined }
      pace_remove_space_member: {
        Args: { p_member: string; p_space: string }
        Returns: undefined
      }
      pace_revoke_space_invites: {
        Args: { p_space: string }
        Returns: undefined
      }
      pace_set_task_completion: {
        Args: {
          p_done: boolean
          p_has_next: boolean
          p_next_due: string
          p_next_planned: string
          p_task: string
        }
        Returns: undefined
      }
      pace_skip_task_occurrence: {
        Args: { p_next_due: string; p_next_planned: string; p_task: string }
        Returns: undefined
      }
      pace_study_member_names: {
        Args: { p_space: string }
        Returns: {
          display_name: string
          user_id: string
        }[]
      }
      pace_submit_feedback: {
        Args: {
          p_category: string
          p_description: string
          p_submission_id: string
          p_title: string
        }
        Returns: string
      }
      pace_valid_appearance: { Args: { value: Json }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
