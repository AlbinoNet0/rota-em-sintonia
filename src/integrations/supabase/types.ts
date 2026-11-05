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
      collaborator_accounts: {
        Row: {
          collaborator_id: string
          linked_at: string
          linked_by: string
          user_id: string
        }
        Insert: {
          collaborator_id: string
          linked_at?: string
          linked_by: string
          user_id: string
        }
        Update: {
          collaborator_id?: string
          linked_at?: string
          linked_by?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_accounts_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: true
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborators: {
        Row: {
          id: string
          matricula: string
          name: string
          phone: string
          status: string
          updated_at: string
        }
        Insert: {
          id: string
          matricula: string
          name: string
          phone?: string
          status?: string
          updated_at?: string
        }
        Update: {
          id?: string
          matricula?: string
          name?: string
          phone?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          username: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          username: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          username?: string
        }
        Relationships: []
      }
      prototype_workspaces: {
        Row: {
          payload: Json
          revision: number
          updated_at: string
          user_id: string
        }
        Insert: {
          payload: Json
          revision?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          payload?: Json
          revision?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      route_changes: {
        Row: {
          base_version: number
          created_at: string
          created_by: string
          description: string
          expires_at: string | null
          id: string
          new_points: Json
          responded_at: string | null
          route_id: string
          status: string
        }
        Insert: {
          base_version: number
          created_at?: string
          created_by: string
          description: string
          expires_at?: string | null
          id?: string
          new_points: Json
          responded_at?: string | null
          route_id: string
          status?: string
        }
        Update: {
          base_version?: number
          created_at?: string
          created_by?: string
          description?: string
          expires_at?: string | null
          id?: string
          new_points?: Json
          responded_at?: string | null
          route_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_changes_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_events: {
        Row: {
          accuracy: number | null
          category: string | null
          collaborator_id: string
          device_id: string | null
          event_type: string
          id: string
          lat: number | null
          lng: number | null
          note: string | null
          occurred_at: string
          point_id: string | null
          received_at: string
          route_id: string
          submitted_by: string
        }
        Insert: {
          accuracy?: number | null
          category?: string | null
          collaborator_id: string
          device_id?: string | null
          event_type: string
          id: string
          lat?: number | null
          lng?: number | null
          note?: string | null
          occurred_at: string
          point_id?: string | null
          received_at?: string
          route_id: string
          submitted_by: string
        }
        Update: {
          accuracy?: number | null
          category?: string | null
          collaborator_id?: string
          device_id?: string | null
          event_type?: string
          id?: string
          lat?: number | null
          lng?: number | null
          note?: string | null
          occurred_at?: string
          point_id?: string | null
          received_at?: string
          route_id?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_events_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_events_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_points: {
        Row: {
          address: string
          id: string
          lat: number | null
          lng: number | null
          name: string
          position: number
          route_id: string
          route_version: number
        }
        Insert: {
          address?: string
          id: string
          lat?: number | null
          lng?: number | null
          name: string
          position: number
          route_id: string
          route_version: number
        }
        Update: {
          address?: string
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          position?: number
          route_id?: string
          route_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "route_points_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_schedules: {
        Row: {
          active: boolean
          ends_on: string | null
          id: string
          route_id: string
          scheduled_time: string
          starts_on: string
          time_zone: string
          updated_at: string
          updated_by: string
          weekdays: number[]
        }
        Insert: {
          active?: boolean
          ends_on?: string | null
          id?: string
          route_id: string
          scheduled_time: string
          starts_on: string
          time_zone?: string
          updated_at?: string
          updated_by: string
          weekdays: number[]
        }
        Update: {
          active?: boolean
          ends_on?: string | null
          id?: string
          route_id?: string
          scheduled_time?: string
          starts_on?: string
          time_zone?: string
          updated_at?: string
          updated_by?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "route_schedules_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: true
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      routes: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          code: string
          collaborator_id: string | null
          display_number: number
          finished_at: string | null
          id: string
          name: string
          schedule_id: string | null
          scheduled_at: string | null
          scheduled_for: string | null
          started_at: string | null
          status: string
          updated_at: string
          vehicle_id: string | null
          version: number
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          code: string
          collaborator_id?: string | null
          display_number?: never
          finished_at?: string | null
          id: string
          name: string
          schedule_id?: string | null
          scheduled_at?: string | null
          scheduled_for?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
          version?: number
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          code?: string
          collaborator_id?: string | null
          display_number?: never
          finished_at?: string | null
          id?: string
          name?: string
          schedule_id?: string | null
          scheduled_at?: string | null
          scheduled_for?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "routes_collaborator_id_fkey"
            columns: ["collaborator_id"]
            isOneToOne: false
            referencedRelation: "collaborators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "route_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      security_events: {
        Row: {
          actor_id: string
          created_at: string
          event: string
          id: string
        }
        Insert: {
          actor_id: string
          created_at?: string
          event: string
          id?: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          event?: string
          id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehicles: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          capacity: string
          id: string
          model: string
          plate: string
          status: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          capacity?: string
          id: string
          model?: string
          plate: string
          status?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          capacity?: string
          id?: string
          model?: string
          plate?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _materialize_route_occurrences: {
        Args: { _days?: number }
        Returns: number
      }
      account_mfa_satisfied: { Args: never; Returns: boolean }
      admin_assign_route: {
        Args: {
          _collaborator_id: string
          _route_id: string
          _vehicle_id: string
        }
        Returns: Json
      }
      admin_link_collaborator: {
        Args: { _collaborator_id: string; _user_id: string }
        Returns: undefined
      }
      admin_materialize_route_occurrences: { Args: never; Returns: number }
      admin_save_route: {
        Args: {
          _code: string
          _expected_version?: number
          _id: string
          _name: string
          _points: Json
        }
        Returns: Json
      }
      admin_save_route_schedule: {
        Args: {
          _active: boolean
          _ends_on: string
          _route_id: string
          _scheduled_time: string
          _starts_on: string
          _weekdays: number[]
        }
        Returns: Json
      }
      admin_set_route_archived: {
        Args: { _archived: boolean; _route_id: string }
        Returns: Json
      }
      admin_set_vehicle_archived: {
        Args: { _archived: boolean; _vehicle_id: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_operational_admin: { Args: never; Returns: boolean }
      mobile_pull: { Args: { _since?: string }; Returns: Json }
      mobile_push_events: { Args: { _events: Json }; Returns: Json }
      mobile_respond_change: {
        Args: { _accept: boolean; _change_id: string }
        Returns: string
      }
      my_collaborator_id: { Args: never; Returns: string }
      save_prototype_workspace: {
        Args: { _expected_revision: number; _payload: Json }
        Returns: number
      }
      set_account_admin: {
        Args: { _enabled: boolean; _user_id: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
