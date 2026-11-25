export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      collaborator_accounts: {
        Row: {
          collaborator_id: string;
          linked_at: string;
          linked_by: string;
          user_id: string;
        };
        Insert: {
          collaborator_id: string;
          linked_at?: string;
          linked_by: string;
          user_id: string;
        };
        Update: {
          collaborator_id?: string;
          linked_at?: string;
          linked_by?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "collaborator_accounts_collaborator_id_fkey";
            columns: ["collaborator_id"];
            isOneToOne: true;
            referencedRelation: "collaborators";
            referencedColumns: ["id"];
          },
        ];
      };
      collaborators: {
        Row: {
          id: string;
          matricula: string;
          name: string;
          phone: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          matricula: string;
          name: string;
          phone?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          matricula?: string;
          name?: string;
          phone?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          username: string;
        };
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id: string;
          username: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          username?: string;
        };
        Relationships: [];
      };
      prototype_workspaces: {
        Row: {
          payload: Json;
          revision: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          payload: Json;
          revision?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          payload?: Json;
          revision?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      route_changes: {
        Row: {
          base_version: number;
          created_at: string;
          created_by: string;
          description: string;
          expires_at: string | null;
          id: string;
          new_points: Json;
          responded_at: string | null;
          route_id: string;
          status: string;
        };
        Insert: {
          base_version: number;
          created_at?: string;
          created_by: string;
          description: string;
          expires_at?: string | null;
          id?: string;
          new_points: Json;
          responded_at?: string | null;
          route_id: string;
          status?: string;
        };
        Update: {
          base_version?: number;
          created_at?: string;
          created_by?: string;
          description?: string;
          expires_at?: string | null;
          id?: string;
          new_points?: Json;
          responded_at?: string | null;
          route_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "route_changes_route_id_fkey";
            columns: ["route_id"];
            isOneToOne: false;
            referencedRelation: "routes";
            referencedColumns: ["id"];
          },
        ];
      };
      route_events: {
        Row: {
          accuracy: number | null;
          category: string | null;
          collaborator_id: string;
          device_id: string | null;
          event_type: string;
          id: string;
          lat: number | null;
          lng: number | null;
          note: string | null;
          occurred_at: string;
          point_id: string | null;
          received_at: string;
          route_id: string;
          submitted_by: string;
        };
        Insert: {
          accuracy?: number | null;
          category?: string | null;
          collaborator_id: string;
          device_id?: string | null;
          event_type: string;
          id: string;
          lat?: number | null;
          lng?: number | null;
          note?: string | null;
          occurred_at: string;
          point_id?: string | null;
          received_at?: string;
          route_id: string;
          submitted_by: string;
        };
        Update: {
          accuracy?: number | null;
          category?: string | null;
          collaborator_id?: string;
          device_id?: string | null;
          event_type?: string;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          note?: string | null;
          occurred_at?: string;
          point_id?: string | null;
          received_at?: string;
          route_id?: string;
          submitted_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "route_events_collaborator_id_fkey";
            columns: ["collaborator_id"];
            isOneToOne: false;
            referencedRelation: "collaborators";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "route_events_route_id_fkey";
            columns: ["route_id"];
            isOneToOne: false;
            referencedRelation: "routes";
            referencedColumns: ["id"];
          },
        ];
      };
      route_groups: {
        Row: {
          active: boolean;
          archived_at: string | null;
          code: string;
          collaborator_id: string | null;
          created_at: string;
          id: string;
          name: string;
          original_code: string | null;
          updated_at: string;
          vehicle_id: string | null;
          version: number;
        };
        Insert: {
          active?: boolean;
          archived_at?: string | null;
          code: string;
          collaborator_id?: string | null;
          created_at?: string;
          id: string;
          name: string;
          original_code?: string | null;
          updated_at?: string;
          vehicle_id?: string | null;
          version?: number;
        };
        Update: {
          active?: boolean;
          archived_at?: string | null;
          code?: string;
          collaborator_id?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          original_code?: string | null;
          updated_at?: string;
          vehicle_id?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "route_groups_collaborator_id_fkey";
            columns: ["collaborator_id"];
            isOneToOne: false;
            referencedRelation: "collaborators";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "route_groups_vehicle_id_fkey";
            columns: ["vehicle_id"];
            isOneToOne: false;
            referencedRelation: "vehicles";
            referencedColumns: ["id"];
          },
        ];
      };
      route_points: {
        Row: {
          address: string;
          arrival_time: string | null;
          departure_time: string | null;
          id: string;
          lat: number | null;
          lng: number | null;
          name: string;
          position: number;
          route_id: string;
          route_version: number;
        };
        Insert: {
          address?: string;
          arrival_time?: string | null;
          departure_time?: string | null;
          id: string;
          lat?: number | null;
          lng?: number | null;
          name: string;
          position: number;
          route_id: string;
          route_version: number;
        };
        Update: {
          address?: string;
          arrival_time?: string | null;
          departure_time?: string | null;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          name?: string;
          position?: number;
          route_id?: string;
          route_version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "route_points_route_id_fkey";
            columns: ["route_id"];
            isOneToOne: false;
            referencedRelation: "routes";
            referencedColumns: ["id"];
          },
        ];
      };
      route_schedules: {
        Row: {
          active: boolean;
          ends_on: string | null;
          id: string;
          route_id: string;
          scheduled_time: string;
          starts_on: string;
          time_zone: string;
          updated_at: string;
          updated_by: string;
          weekdays: number[];
        };
        Insert: {
          active?: boolean;
          ends_on?: string | null;
          id?: string;
          route_id: string;
          scheduled_time: string;
          starts_on: string;
          time_zone?: string;
          updated_at?: string;
          updated_by: string;
          weekdays: number[];
        };
        Update: {
          active?: boolean;
          ends_on?: string | null;
          id?: string;
          route_id?: string;
          scheduled_time?: string;
          starts_on?: string;
          time_zone?: string;
          updated_at?: string;
          updated_by?: string;
          weekdays?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "route_schedules_route_id_fkey";
            columns: ["route_id"];
            isOneToOne: true;
            referencedRelation: "routes";
            referencedColumns: ["id"];
          },
        ];
      };
      route_subroute_stops: {
        Row: {
          arrival_time: string | null;
          departure_time: string | null;
          id: string;
          position: number;
          subroute_id: string;
          unit_id: string;
        };
        Insert: {
          arrival_time?: string | null;
          departure_time?: string | null;
          id: string;
          position: number;
          subroute_id: string;
          unit_id: string;
        };
        Update: {
          arrival_time?: string | null;
          departure_time?: string | null;
          id?: string;
          position?: number;
          subroute_id?: string;
          unit_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "route_subroute_stops_subroute_id_fkey";
            columns: ["subroute_id"];
            isOneToOne: false;
            referencedRelation: "route_subroutes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "route_subroute_stops_unit_id_fkey";
            columns: ["unit_id"];
            isOneToOne: false;
            referencedRelation: "units";
            referencedColumns: ["id"];
          },
        ];
      };
      route_subroutes: {
        Row: {
          active: boolean;
          archived_at: string | null;
          code: string | null;
          collaborator_override_id: string | null;
          ends_on: string | null;
          id: string;
          name: string;
          route_group_id: string;
          starts_on: string;
          updated_at: string;
          updated_by: string;
          version: number;
          weekdays: number[];
        };
        Insert: {
          active?: boolean;
          archived_at?: string | null;
          code?: string | null;
          collaborator_override_id?: string | null;
          ends_on?: string | null;
          id?: string;
          name: string;
          route_group_id: string;
          starts_on: string;
          updated_at?: string;
          updated_by: string;
          version?: number;
          weekdays: number[];
        };
        Update: {
          active?: boolean;
          archived_at?: string | null;
          code?: string | null;
          collaborator_override_id?: string | null;
          ends_on?: string | null;
          id?: string;
          name?: string;
          route_group_id?: string;
          starts_on?: string;
          updated_at?: string;
          updated_by?: string;
          version?: number;
          weekdays?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "route_subroutes_collaborator_override_id_fkey";
            columns: ["collaborator_override_id"];
            isOneToOne: false;
            referencedRelation: "collaborators";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "route_subroutes_route_group_id_fkey";
            columns: ["route_group_id"];
            isOneToOne: false;
            referencedRelation: "route_groups";
            referencedColumns: ["id"];
          },
        ];
      };
      routes: {
        Row: {
          archived_at: string | null;
          archived_by: string | null;
          assignment_source: string | null;
          code: string;
          collaborator_id: string | null;
          display_number: number;
          finished_at: string | null;
          id: string;
          name: string;
          original_display_number: number | null;
          route_group_id: string | null;
          schedule_id: string | null;
          scheduled_at: string | null;
          scheduled_for: string | null;
          started_at: string | null;
          status: string;
          subroute_id: string | null;
          updated_at: string;
          vehicle_id: string | null;
          version: number;
        };
        Insert: {
          archived_at?: string | null;
          archived_by?: string | null;
          assignment_source?: string | null;
          code: string;
          collaborator_id?: string | null;
          display_number: number;
          finished_at?: string | null;
          id: string;
          name: string;
          original_display_number?: number | null;
          route_group_id?: string | null;
          schedule_id?: string | null;
          scheduled_at?: string | null;
          scheduled_for?: string | null;
          started_at?: string | null;
          status?: string;
          subroute_id?: string | null;
          updated_at?: string;
          vehicle_id?: string | null;
          version?: number;
        };
        Update: {
          archived_at?: string | null;
          archived_by?: string | null;
          assignment_source?: string | null;
          code?: string;
          collaborator_id?: string | null;
          display_number?: number;
          finished_at?: string | null;
          id?: string;
          name?: string;
          original_display_number?: number | null;
          route_group_id?: string | null;
          schedule_id?: string | null;
          scheduled_at?: string | null;
          scheduled_for?: string | null;
          started_at?: string | null;
          status?: string;
          subroute_id?: string | null;
          updated_at?: string;
          vehicle_id?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "routes_collaborator_id_fkey";
            columns: ["collaborator_id"];
            isOneToOne: false;
            referencedRelation: "collaborators";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "routes_route_group_id_fkey";
            columns: ["route_group_id"];
            isOneToOne: false;
            referencedRelation: "route_groups";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "routes_schedule_id_fkey";
            columns: ["schedule_id"];
            isOneToOne: false;
            referencedRelation: "route_schedules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "routes_subroute_id_fkey";
            columns: ["subroute_id"];
            isOneToOne: false;
            referencedRelation: "route_subroutes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "routes_vehicle_id_fkey";
            columns: ["vehicle_id"];
            isOneToOne: false;
            referencedRelation: "vehicles";
            referencedColumns: ["id"];
          },
        ];
      };
      security_events: {
        Row: {
          actor_id: string;
          created_at: string;
          details: Json;
          event: string;
          id: string;
          result: string;
          session_key: string | null;
          source: string;
          target_collaborator_id: string | null;
          target_user_id: string | null;
        };
        Insert: {
          actor_id: string;
          created_at?: string;
          details?: Json;
          event: string;
          id?: string;
          result?: string;
          session_key?: string | null;
          source?: string;
          target_collaborator_id?: string | null;
          target_user_id?: string | null;
        };
        Update: {
          actor_id?: string;
          created_at?: string;
          details?: Json;
          event?: string;
          id?: string;
          result?: string;
          session_key?: string | null;
          source?: string;
          target_collaborator_id?: string | null;
          target_user_id?: string | null;
        };
        Relationships: [];
      };
      units: {
        Row: {
          active: boolean;
          address: string;
          created_at: string;
          id: string;
          lat: number;
          lng: number;
          name: string;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          address: string;
          created_at?: string;
          id: string;
          lat: number;
          lng: number;
          name: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          address?: string;
          created_at?: string;
          id?: string;
          lat?: number;
          lng?: number;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      vehicles: {
        Row: {
          archived_at: string | null;
          archived_by: string | null;
          capacity: string;
          id: string;
          model: string;
          plate: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          archived_by?: string | null;
          capacity?: string;
          id: string;
          model?: string;
          plate: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          archived_by?: string | null;
          capacity?: string;
          id?: string;
          model?: string;
          plate?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      _materialize_route_occurrences: {
        Args: { _days?: number };
        Returns: number;
      };
      _materialize_route_subroute_occurrences: {
        Args: { _days?: number };
        Returns: number;
      };
      account_mfa_satisfied: { Args: never; Returns: boolean };
      admin_access_logs: {
        Args: {
          _event?: string;
          _from?: string;
          _page?: number;
          _result?: string;
          _search?: string;
          _to?: string;
        };
        Returns: Json;
      };
      admin_assign_route: {
        Args: {
          _collaborator_id: string;
          _route_id: string;
          _vehicle_id: string;
        };
        Returns: Json;
      };
      admin_assign_route_group: {
        Args: {
          _collaborator_id: string;
          _route_group_id: string;
          _vehicle_id: string;
        };
        Returns: Json;
      };
      admin_assign_subroute: {
        Args: { _collaborator_id: string; _subroute_id: string };
        Returns: Json;
      };
      admin_link_collaborator: {
        Args: { _collaborator_id: string; _user_id: string };
        Returns: undefined;
      };
      admin_materialize_route_occurrences: { Args: never; Returns: number };
      admin_save_route: {
        Args: {
          _code: string;
          _expected_version?: number;
          _id: string;
          _name: string;
          _points: Json;
        };
        Returns: Json;
      };
      admin_save_route_group: {
        Args: { _code: string; _id: string; _name: string };
        Returns: Json;
      };
      admin_save_route_schedule: {
        Args: {
          _active: boolean;
          _ends_on: string;
          _route_id: string;
          _scheduled_time: string;
          _starts_on: string;
          _weekdays: number[];
        };
        Returns: Json;
      };
      admin_save_subroute: {
        Args: {
          _active: boolean;
          _ends_on: string;
          _id: string;
          _name: string;
          _route_group_id: string;
          _starts_on: string;
          _stops: Json;
          _weekdays: number[];
        };
        Returns: Json;
      };
      admin_save_unit: {
        Args: {
          _active?: boolean;
          _address: string;
          _id: string;
          _lat: number;
          _lng: number;
          _name: string;
        };
        Returns: Json;
      };
      admin_set_route_archived: {
        Args: { _archived: boolean; _route_id: string };
        Returns: Json;
      };
      admin_set_vehicle_archived: {
        Args: { _archived: boolean; _vehicle_id: string };
        Returns: Json;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_operational_admin: { Args: never; Returns: boolean };
      mobile_pull: { Args: { _since?: string }; Returns: Json };
      mobile_push_events: { Args: { _events: Json }; Returns: Json };
      mobile_respond_change: {
        Args: { _accept: boolean; _change_id: string };
        Returns: string;
      };
      my_collaborator_id: { Args: never; Returns: string };
      record_access_audit: {
        Args: {
          _actor: string;
          _collaborator?: string;
          _details?: Json;
          _event: string;
          _result?: string;
          _target_user?: string;
        };
        Returns: undefined;
      };
      record_verified_access: {
        Args: { _logout?: boolean };
        Returns: undefined;
      };
      save_prototype_workspace: {
        Args: { _expected_revision: number; _payload: Json };
        Returns: number;
      };
      set_account_admin: {
        Args: { _enabled: boolean; _user_id: string };
        Returns: undefined;
      };
    };
    Enums: {
      app_role: "admin" | "user";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const;
