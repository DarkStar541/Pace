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
      browser_push_subscriptions: {
        Row: { user_id: string; endpoint: string; p256dh: string; auth_key: string; last_sent: string | null }
        Insert: { endpoint: string; p256dh: string; auth_key: string }
        Update: never
        Relationships: []
      }
      study_spaces: {
        Row: { id: string; title: string; owner_id: string; created_at: string }
        Insert: never
        Update: { title: string }
        Relationships: []
      }
      study_space_members: {
        Row: { space_id: string; user_id: string }
        Insert: never
        Update: never
        Relationships: []
      }
      study_items: {
        Row: { id: string; space_id: string; author_id: string | null; kind: "task" | "resource"; title: string; due_date: string | null; url: string | null; done: boolean; created_at: string }
        Insert: { space_id: string; kind: "task" | "resource"; title: string; due_date?: string | null; url?: string | null }
        Update: { done: boolean }
        Relationships: []
      }
      library_entries: {
        Row: { id: string; user_id: string; course_id: string | null; title: string; notes: string; url: string | null; file_path: string | null; file_name: string | null; created_at: string }
        Insert: { course_id?: string | null; title: string; notes?: string; url?: string | null; file_path?: string | null; file_name?: string | null }
        Update: { title?: string; notes?: string; url?: string | null }
        Relationships: []
      }
      capture_inbox: {
        Row: { id: string; user_id: string; text: string; created_at: string }
        Insert: { text: string }
        Update: never
        Relationships: []
      }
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
      courses: {
        Row: {
          canvas_ref: string | null
          aliases: string[]
          archived: boolean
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
          canvas_ref?: string | null
          aliases?: string[]
          archived?: boolean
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
          canvas_ref?: string | null
          aliases?: string[]
          archived?: boolean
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
      pace_submit_feedback: {
        Args: { p_submission_id: string; p_category: string; p_title: string; p_description: string }
        Returns: string
      }
      pace_import_canvas_course: {
        Args: { p_source: string; p_course: Json; p_assignments: Json; p_existing_course?: string }
        Returns: number
      }
      pace_set_task_completion: { Args: { p_task: string; p_done: boolean; p_has_next: boolean; p_next_due: string | null; p_next_planned: string | null }; Returns: undefined }
      pace_skip_task_occurrence: { Args: { p_task: string; p_next_due: string | null; p_next_planned: string | null }; Returns: undefined }
      pace_create_space: { Args: { p_title: string }; Returns: string }
      pace_invite_to_space: { Args: { p_space: string }; Returns: string }
      pace_join_space: { Args: { p_code: string }; Returns: string }
      pace_remove_space_member: { Args: { p_space: string; p_member: string }; Returns: undefined }
      pace_edit_study_item: { Args: { p_item: string; p_title: string; p_due: string | null; p_url: string | null }; Returns: undefined }
      pace_revoke_space_invites: { Args: { p_space: string }; Returns: undefined }
      pace_leave_space: { Args: { p_space: string }; Returns: undefined }

      consume_ai_quick_add_quota: {
        Args: { p_limit?: number; p_user_id: string; p_window_start: string }
        Returns: boolean
      }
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
