export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      adherence_message: {
        Row: {
          body: string | null
          created_at: string
          id: number
          link_label: string | null
          link_url: string | null
          title: string | null
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id: number
          link_label?: string | null
          link_url?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: number
          link_label?: string | null
          link_url?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "adherence_message_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "adherence_message_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adherence_message_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      adherence_message_reads: {
        Row: {
          created_at: string
          member_id: string
          read_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          member_id: string
          read_at?: string
          version: number
        }
        Update: {
          created_at?: string
          member_id?: string
          read_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "adherence_message_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "adherence_message_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adherence_message_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_reads: {
        Row: {
          announcement_id: number
          member_id: string
          read_at: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: number
          member_id: string
          read_at?: string
        }
        Update: {
          announcement_id?: number
          member_id?: string
          read_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "announcement_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          audience: string
          body: string
          code: string | null
          created_by: string | null
          deadline: string
          event_id: number | null
          form_id: number | null
          form_instance_id: number | null
          form_label: string | null
          form_url: string | null
          from_event: boolean
          group_id: number
          has_code: boolean
          id: number
          kind: string
          links: NonNullable<Json>
          min_level: number
          pinned: boolean
          priority: Database["public"]["Enums"]["announce_priority"]
          published_at: string
          rejection_reason: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_status?: string
          audience?: string
          body: string
          code?: string | null
          created_by?: string | null
          deadline?: string
          event_id?: number | null
          form_id?: number | null
          form_instance_id?: number | null
          form_label?: string | null
          form_url?: string | null
          from_event?: boolean
          group_id: number
          has_code?: never
          id?: never
          kind?: string
          links?: NonNullable<Json>
          min_level?: number
          pinned?: boolean
          priority?: Database["public"]["Enums"]["announce_priority"]
          published_at?: string
          rejection_reason?: string | null
          title: string
        }
        Update: {
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_status?: string
          audience?: string
          body?: string
          code?: string | null
          created_by?: string | null
          deadline?: string
          event_id?: number | null
          form_id?: number | null
          form_instance_id?: number | null
          form_label?: string | null
          form_url?: string | null
          from_event?: boolean
          group_id?: number
          has_code?: never
          id?: never
          kind?: string
          links?: NonNullable<Json>
          min_level?: number
          pinned?: boolean
          priority?: Database["public"]["Enums"]["announce_priority"]
          published_at?: string
          rejection_reason?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_approval_decided_by_fkey"
            columns: ["approval_decided_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "announcements_approval_decided_by_fkey"
            columns: ["approval_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_approval_decided_by_fkey"
            columns: ["approval_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_form_instance_id_fkey"
            columns: ["form_instance_id"]
            isOneToOne: false
            referencedRelation: "form_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_team: {
        Row: {
          assignment: string
          member_id: string
          set_at: string
          set_by: string | null
          team_role: string
        }
        ComputedFields: never
        Insert: {
          assignment: string
          member_id: string
          set_at?: string
          set_by?: string | null
          team_role: string
        }
        Update: {
          assignment?: string
          member_id?: string
          set_at?: string
          set_by?: string | null
          team_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_team_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "assignment_team_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_team_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_team_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "assignment_team_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_team_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          created_at: string
          created_by: string
          group_id: number
          id: number
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          group_id: number
          id?: never
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          group_id?: number
          id?: never
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      completed_work_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string
          group_id: number
          id: number
          requester_id: string
          status: string
          task_id: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description: string
          group_id: number
          id?: never
          requester_id: string
          status?: string
          task_id?: number | null
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string
          group_id?: number
          id?: never
          requester_id?: string
          status?: string
          task_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "completed_work_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "completed_work_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "completed_work_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "completed_work_requests_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "completed_work_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "completed_work_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "completed_work_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "completed_work_requests_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "completed_work_requests_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_code_reveals: {
        Row: {
          announcement_id: number
          member_id: string
          revealed_at: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: number
          member_id: string
          revealed_at?: string
        }
        Update: {
          announcement_id?: number
          member_id?: string
          revealed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_code_reveals_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_code_reveals_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "deal_code_reveals_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_code_reveals_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      evaluation_settings: {
        Row: {
          activ_percent: number
          created_at: string
          eligibility_floor: number | null
          id: number
          membership_cutoff: string | null
          points_start_date: string | null
          updated_at: string
          updated_by: string | null
          vot_percent: number
        }
        ComputedFields: never
        Insert: {
          activ_percent?: number
          created_at?: string
          eligibility_floor?: number | null
          id: number
          membership_cutoff?: string | null
          points_start_date?: string | null
          updated_at?: string
          updated_by?: string | null
          vot_percent?: number
        }
        Update: {
          activ_percent?: number
          created_at?: string
          eligibility_floor?: number | null
          id?: number
          membership_cutoff?: string | null
          points_start_date?: string | null
          updated_at?: string
          updated_by?: string | null
          vot_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "evaluation_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "evaluation_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluation_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      event_attendance: {
        Row: {
          checked_in: boolean | null
          event_id: number
          member_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          checked_in?: boolean | null
          event_id: number
          member_id: string
          status?: string
        }
        Update: {
          checked_in?: boolean | null
          event_id?: number
          member_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_attendance_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendance_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "event_attendance_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_attendance_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      event_presence: {
        Row: {
          created_at: string
          difficulty: number | null
          event_id: number
          form_instance_id: number
          form_open_until: string
          form_reopened_at: string | null
          points_set_by: string | null
          rating: number | null
          started_at: string | null
          stopped_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          difficulty?: number | null
          event_id: number
          form_instance_id: number
          form_open_until: string
          form_reopened_at?: string | null
          points_set_by?: string | null
          rating?: number | null
          started_at?: string | null
          stopped_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          difficulty?: number | null
          event_id?: number
          form_instance_id?: number
          form_open_until?: string
          form_reopened_at?: string | null
          points_set_by?: string | null
          rating?: number | null
          started_at?: string | null
          stopped_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_presence_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_presence_form_instance_id_fkey"
            columns: ["form_instance_id"]
            isOneToOne: true
            referencedRelation: "form_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_presence_points_set_by_fkey"
            columns: ["points_set_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "event_presence_points_set_by_fkey"
            columns: ["points_set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_presence_points_set_by_fkey"
            columns: ["points_set_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      event_presence_entries: {
        Row: {
          code_given_at: string
          created_at: string
          event_id: number
          form_sent_at: string | null
          member_id: string
          no_points_reason: string | null
          removed_at: string | null
          removed_by: string | null
          task_id: number | null
        }
        ComputedFields: never
        Insert: {
          code_given_at?: string
          created_at?: string
          event_id: number
          form_sent_at?: string | null
          member_id: string
          no_points_reason?: string | null
          removed_at?: string | null
          removed_by?: string | null
          task_id?: number | null
        }
        Update: {
          code_given_at?: string
          created_at?: string
          event_id?: number
          form_sent_at?: string | null
          member_id?: string
          no_points_reason?: string | null
          removed_at?: string | null
          removed_by?: string | null
          task_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "event_presence_entries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "event_presence"
            referencedColumns: ["event_id"]
          },
          {
            foreignKeyName: "event_presence_entries_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "event_presence_entries_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_presence_entries_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_presence_entries_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "event_presence_entries_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_presence_entries_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_presence_entries_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "event_presence_entries_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          all_day: boolean
          announce_on_approval: boolean
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          group_id: number
          id: number
          location: string | null
          min_level: number
          rejection_reason: string | null
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          announce_on_approval?: boolean
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_status?: string
          campaign_id?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          group_id: number
          id?: never
          location?: string | null
          min_level?: number
          rejection_reason?: string | null
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at?: string
        }
        Update: {
          all_day?: boolean
          announce_on_approval?: boolean
          approval_decided_at?: string | null
          approval_decided_by?: string | null
          approval_status?: string
          campaign_id?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          group_id?: number
          id?: never
          location?: string | null
          min_level?: number
          rejection_reason?: string | null
          starts_at?: string
          title?: string
          type?: Database["public"]["Enums"]["event_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_approval_decided_by_fkey"
            columns: ["approval_decided_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "events_approval_decided_by_fkey"
            columns: ["approval_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_approval_decided_by_fkey"
            columns: ["approval_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      form_answers: {
        Row: {
          created_at: string
          id: number
          option_id: number | null
          question_id: number
          response_id: number
          scale: number | null
          text: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          option_id?: number | null
          question_id: number
          response_id: number
          scale?: number | null
          text?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          option_id?: number | null
          question_id?: number
          response_id?: number
          scale?: number | null
          text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "form_answers_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "form_question_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "form_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_answers_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "form_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      form_instances: {
        Row: {
          answers_stopped_at: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          form_id: number
          group_id: number | null
          id: number
          label: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answers_stopped_at?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          form_id: number
          group_id?: number | null
          id?: never
          label?: string | null
          updated_at?: string
        }
        Update: {
          answers_stopped_at?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          form_id?: number
          group_id?: number | null
          id?: never
          label?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "form_instances_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "form_instances_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_instances_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_instances_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_instances_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      form_question_options: {
        Row: {
          created_at: string
          id: number
          label: string
          position: number
          question_id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          label: string
          position: number
          question_id: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: never
          label?: string
          position?: number
          question_id?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "form_question_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "form_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      form_questions: {
        Row: {
          created_at: string
          form_id: number
          id: number
          position: number
          required: boolean
          scale_max_label: string | null
          scale_min_label: string | null
          text: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          form_id: number
          id?: never
          position: number
          required?: boolean
          scale_max_label?: string | null
          scale_min_label?: string | null
          text: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          form_id?: number
          id?: never
          position?: number
          required?: boolean
          scale_max_label?: string | null
          scale_min_label?: string | null
          text?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "form_questions_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
        ]
      }
      form_responses: {
        Row: {
          created_at: string
          groups_at: number[] | null
          id: number
          instance_id: number
          member_id: string
          role_at: Database["public"]["Enums"]["member_role"]
          sent_at: string
          via_announcement_id: number | null
          via_label: string | null
          via_resource_id: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          groups_at?: number[] | null
          id?: never
          instance_id: number
          member_id: string
          role_at: Database["public"]["Enums"]["member_role"]
          sent_at?: string
          via_announcement_id?: number | null
          via_label?: string | null
          via_resource_id?: number | null
        }
        Update: {
          created_at?: string
          groups_at?: number[] | null
          id?: never
          instance_id?: number
          member_id?: string
          role_at?: Database["public"]["Enums"]["member_role"]
          sent_at?: string
          via_announcement_id?: number | null
          via_label?: string | null
          via_resource_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "form_responses_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "form_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_responses_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "form_responses_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_responses_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_responses_via_announcement_id_fkey"
            columns: ["via_announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_responses_via_resource_id_fkey"
            columns: ["via_resource_id"]
            isOneToOne: false
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
        ]
      }
      form_wording_changes: {
        Row: {
          changed_at: string
          created_at: string
          field: string
          id: number
          option_id: number | null
          previous_text: string | null
          question_id: number | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          created_at?: string
          field: string
          id?: never
          option_id?: number | null
          previous_text?: string | null
          question_id?: number | null
        }
        Update: {
          changed_at?: string
          created_at?: string
          field?: string
          id?: never
          option_id?: number | null
          previous_text?: string | null
          question_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "form_wording_changes_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "form_question_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_wording_changes_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "form_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      forms: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          description: string | null
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          group_id: number
          id?: never
          instance_mode: string
          min_level?: number
          title: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          group_id?: number
          id?: never
          instance_mode?: string
          min_level?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "forms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forms_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_applications: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          group_id: number
          id: number
          member_id: string
          note: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          group_id: number
          id?: never
          member_id: string
          note?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          group_id?: number
          id?: never
          member_id?: string
          note?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_applications_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "group_applications_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_applications_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_applications_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_applications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "group_applications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_applications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          created_at: string
          group_id: number
          group_role: string
          member_id: string
          position_title: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: number
          group_role?: string
          member_id: string
          position_title?: string | null
        }
        Update: {
          created_at?: string
          group_id?: number
          group_role?: string
          member_id?: string
          position_title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "group_members_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          accepts_applications: boolean
          application_form_label: string | null
          application_form_url: string | null
          application_level: number | null
          automatic_membership: boolean
          category: string
          color: string | null
          competes_in_cup: boolean
          counts_toward_parent_cup: boolean
          created_at: string
          created_by: string | null
          id: number
          is_organization: boolean
          is_private: boolean
          manager_title: string | null
          min_level: number
          name: string
          parent_id: number | null
          path: number[]
          responsible_title: string | null
          shared_work_visibility: boolean
          short: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepts_applications?: boolean
          application_form_label?: string | null
          application_form_url?: string | null
          application_level?: number | null
          automatic_membership?: boolean
          category: string
          color?: string | null
          competes_in_cup?: boolean
          counts_toward_parent_cup?: boolean
          created_at?: string
          created_by?: string | null
          id?: never
          is_organization?: boolean
          is_private?: boolean
          manager_title?: string | null
          min_level?: number
          name: string
          parent_id?: number | null
          path: number[]
          responsible_title?: string | null
          shared_work_visibility?: boolean
          short?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          accepts_applications?: boolean
          application_form_label?: string | null
          application_form_url?: string | null
          application_level?: number | null
          automatic_membership?: boolean
          category?: string
          color?: string | null
          competes_in_cup?: boolean
          counts_toward_parent_cup?: boolean
          created_at?: string
          created_by?: string | null
          id?: never
          is_organization?: boolean
          is_private?: boolean
          manager_title?: string | null
          min_level?: number
          name?: string
          parent_id?: number | null
          path?: number[]
          responsible_title?: string | null
          shared_work_visibility?: boolean
          short?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "groups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_task_imports: {
        Row: {
          created_at: string
          imported_by: string | null
          sheet_id: string | null
          sheet_row: number
          task_id: number | null
          tracker_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          imported_by?: string | null
          sheet_id?: string | null
          sheet_row: number
          task_id?: number | null
          tracker_id: string
        }
        Update: {
          created_at?: string
          imported_by?: string | null
          sheet_id?: string | null
          sheet_row?: number
          task_id?: number | null
          tracker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legacy_task_imports_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "legacy_task_imports_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_task_imports_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_task_imports_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "legacy_task_imports_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      member_group_unselected: {
        Row: {
          created_at: string
          group_id: number
          member_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: number
          member_id: string
        }
        Update: {
          created_at?: string
          group_id?: number
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_group_unselected_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_group_unselected_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "member_group_unselected_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_group_unselected_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      member_imports: {
        Row: {
          created_at: string
          imported_by: string | null
          member_id: string
          problems: string[]
          sheet_email: string
          sheet_row: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          imported_by?: string | null
          member_id: string
          problems?: string[]
          sheet_email: string
          sheet_row: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          imported_by?: string | null
          member_id?: string
          problems?: string[]
          sheet_email?: string
          sheet_row?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_imports_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "member_imports_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_imports_imported_by_fkey"
            columns: ["imported_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_imports_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "member_imports_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_imports_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_email_preferences: {
        Row: {
          created_at: string
          digest_enabled: boolean
          member_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          digest_enabled?: boolean
          member_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          digest_enabled?: boolean
          member_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_email_preferences_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "notification_email_preferences_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_email_preferences_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_push_preferences: {
        Row: {
          created_at: string
          kind: Database["public"]["Enums"]["noti_kind"]
          member_id: string
          push_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: Database["public"]["Enums"]["noti_kind"]
          member_id: string
          push_enabled: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          kind?: Database["public"]["Enums"]["noti_kind"]
          member_id?: string
          push_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_push_preferences_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "notification_push_preferences_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_push_preferences_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          critical: boolean
          dedupe_key: string | null
          digested_at: string | null
          icon: string | null
          id: number
          kind: Database["public"]["Enums"]["noti_kind"]
          link: string | null
          member_id: string
          read: boolean
          subject: string | null
          task_id: number | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          critical?: boolean
          dedupe_key?: string | null
          digested_at?: string | null
          icon?: string | null
          id?: never
          kind: Database["public"]["Enums"]["noti_kind"]
          link?: string | null
          member_id: string
          read?: boolean
          subject?: string | null
          task_id?: number | null
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          critical?: boolean
          dedupe_key?: string | null
          digested_at?: string | null
          icon?: string | null
          id?: never
          kind?: Database["public"]["Enums"]["noti_kind"]
          link?: string | null
          member_id?: string
          read?: boolean
          subject?: string | null
          task_id?: number | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "notifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      org_settings: {
        Row: {
          created_at: string
          key: string
          updated_at: string
          updated_by: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: string | null
        }
        Update: {
          created_at?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "org_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      points_ledger: {
        Row: {
          awarded_by: string | null
          created_at: string
          deleted_task_title: string | null
          delta: number
          evaluation_id: number | null
          id: number
          member_id: string
          note: string | null
          reason: string
          task_id: number | null
        }
        ComputedFields: never
        Insert: {
          awarded_by?: string | null
          created_at?: string
          deleted_task_title?: string | null
          delta: number
          evaluation_id?: number | null
          id?: never
          member_id: string
          note?: string | null
          reason: string
          task_id?: number | null
        }
        Update: {
          awarded_by?: string | null
          created_at?: string
          deleted_task_title?: string | null
          delta?: number
          evaluation_id?: number | null
          id?: never
          member_id?: string
          note?: string | null
          reason?: string
          task_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "points_ledger_awarded_by_fkey"
            columns: ["awarded_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "points_ledger_awarded_by_fkey"
            columns: ["awarded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_awarded_by_fkey"
            columns: ["awarded_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "task_evaluations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "points_ledger_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "points_ledger_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      privacy_notice_acknowledgements: {
        Row: {
          acknowledged_at: string
          member_id: string
          notice_version: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string
          member_id: string
          notice_version: string
        }
        Update: {
          acknowledged_at?: string
          member_id?: string
          notice_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "privacy_notice_acknowledgements_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "privacy_notice_acknowledgements_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "privacy_notice_acknowledgements_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_color: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          invited_at: string | null
          joined_at: string | null
          nickname: string | null
          phone: string | null
          role: Database["public"]["Enums"]["member_role"]
          status: Database["public"]["Enums"]["member_status"]
          university: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_color?: string | null
          created_at?: string
          email: string
          full_name: string
          id: string
          invited_at?: string | null
          joined_at?: string | null
          nickname?: string | null
          phone?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          status?: Database["public"]["Enums"]["member_status"]
          university?: string | null
        }
        Update: {
          avatar_color?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          invited_at?: string | null
          joined_at?: string | null
          nickname?: string | null
          phone?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          status?: Database["public"]["Enums"]["member_status"]
          university?: string | null
        }
        Relationships: []
      }
      promotion_candidates: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          id: number
          member_id: string
          reason: string | null
          role_evaluation_id: number | null
          task_points: number
          tenure_since: string
          threshold_used: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          id?: never
          member_id: string
          reason?: string | null
          role_evaluation_id?: number | null
          task_points: number
          tenure_since: string
          threshold_used: number
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          id?: never
          member_id?: string
          reason?: string | null
          role_evaluation_id?: number | null
          task_points?: number
          tenure_since?: string
          threshold_used?: number
        }
        Relationships: [
          {
            foreignKeyName: "promotion_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "promotion_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_candidates_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "promotion_candidates_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_candidates_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_candidates_role_evaluation_id_fkey"
            columns: ["role_evaluation_id"]
            isOneToOne: false
            referencedRelation: "role_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      promotion_threshold_changes: {
        Row: {
          changed_at: string
          changed_by: string | null
          field: string
          from_date: string | null
          from_value: number | null
          id: number
          kind: string | null
          promotion_rule_id: number | null
          role_evaluation_id: number | null
          source: string
          to_date: string | null
          to_value: number | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          field?: string
          from_date?: string | null
          from_value?: number | null
          id?: never
          kind?: string | null
          promotion_rule_id?: number | null
          role_evaluation_id?: number | null
          source: string
          to_date?: string | null
          to_value?: number | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          field?: string
          from_date?: string | null
          from_value?: number | null
          id?: never
          kind?: string | null
          promotion_rule_id?: number | null
          role_evaluation_id?: number | null
          source?: string
          to_date?: string | null
          to_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "promotion_threshold_changes_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "promotion_threshold_changes_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_threshold_changes_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_threshold_changes_kind_fkey"
            columns: ["kind"]
            isOneToOne: false
            referencedRelation: "promotion_thresholds"
            referencedColumns: ["kind"]
          },
          {
            foreignKeyName: "promotion_threshold_changes_role_evaluation_id_fkey"
            columns: ["role_evaluation_id"]
            isOneToOne: false
            referencedRelation: "role_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      promotion_thresholds: {
        Row: {
          created_at: string
          kind: string
          threshold: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          threshold?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          kind?: string
          threshold?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "promotion_thresholds_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "promotion_thresholds_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_thresholds_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      push_deliveries: {
        Row: {
          attempts: number
          created_at: string
          id: number
          last_error: string | null
          next_attempt_at: string
          notification_id: number
          sent_at: string | null
          status: string
          token_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id?: never
          last_error?: string | null
          next_attempt_at?: string
          notification_id: number
          sent_at?: string | null
          status?: string
          token_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: never
          last_error?: string | null
          next_attempt_at?: string
          notification_id?: number
          sent_at?: string | null
          status?: string
          token_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_deliveries_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "push_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tokens: {
        Row: {
          created_at: string
          id: string
          member_id: string
          platform: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          member_id: string
          platform: string
          token: string
        }
        Update: {
          created_at?: string
          id?: string
          member_id?: string
          platform?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "push_tokens_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_tokens_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      rating_guide: {
        Row: {
          label: string
          multiplier: number
          note: string | null
          rating: number
        }
        ComputedFields: never
        Insert: {
          label: string
          multiplier: number
          note?: string | null
          rating: number
        }
        Update: {
          label?: string
          multiplier?: number
          note?: string | null
          rating?: number
        }
        Relationships: []
      }
      release_note_reads: {
        Row: {
          member_id: string
          seen_through: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          member_id: string
          seen_through: string
          updated_at?: string
        }
        Update: {
          member_id?: string
          seen_through?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "release_note_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "release_note_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "release_note_reads_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      resources: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          form_instance_id: number | null
          group_id: number
          id: number
          min_level: number
          title: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          form_instance_id?: number | null
          group_id: number
          id?: never
          min_level?: number
          title: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          form_instance_id?: number | null
          group_id?: number
          id?: never
          min_level?: number
          title?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "resources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "resources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_form_instance_id_fkey"
            columns: ["form_instance_id"]
            isOneToOne: false
            referencedRelation: "form_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      retention_signals: {
        Row: {
          closed_as: string | null
          closed_at: string | null
          created_at: string
          id: number
          kind: string
          member_id: string
          reason: string
          role_at_listing: Database["public"]["Enums"]["member_role"]
          role_evaluation_id: number | null
          task_points: number | null
          threshold_used: number | null
        }
        ComputedFields: never
        Insert: {
          closed_as?: string | null
          closed_at?: string | null
          created_at?: string
          id?: never
          kind: string
          member_id: string
          reason: string
          role_at_listing: Database["public"]["Enums"]["member_role"]
          role_evaluation_id?: number | null
          task_points?: number | null
          threshold_used?: number | null
        }
        Update: {
          closed_as?: string | null
          closed_at?: string | null
          created_at?: string
          id?: never
          kind?: string
          member_id?: string
          reason?: string
          role_at_listing?: Database["public"]["Enums"]["member_role"]
          role_evaluation_id?: number | null
          task_points?: number | null
          threshold_used?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "retention_signals_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "retention_signals_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "retention_signals_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "retention_signals_role_evaluation_id_fkey"
            columns: ["role_evaluation_id"]
            isOneToOne: false
            referencedRelation: "role_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      role_evaluation_members: {
        Row: {
          below_line: boolean
          listable: boolean
          member_id: string
          points: number
          rank: number | null
          role_at_run: Database["public"]["Enums"]["member_role"]
          role_evaluation_id: number
        }
        ComputedFields: never
        Insert: {
          below_line: boolean
          listable?: boolean
          member_id: string
          points: number
          rank?: number | null
          role_at_run: Database["public"]["Enums"]["member_role"]
          role_evaluation_id: number
        }
        Update: {
          below_line?: boolean
          listable?: boolean
          member_id?: string
          points?: number
          rank?: number | null
          role_at_run?: Database["public"]["Enums"]["member_role"]
          role_evaluation_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "role_evaluation_members_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "role_evaluation_members_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_evaluation_members_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_evaluation_members_role_evaluation_id_fkey"
            columns: ["role_evaluation_id"]
            isOneToOne: false
            referencedRelation: "role_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      role_evaluations: {
        Row: {
          eligibility_floor: number | null
          evaluated_count: number | null
          id: number
          kind: string
          members_recorded: boolean
          membership_cutoff: string | null
          name: string
          percent_used: number | null
          period_from: string
          period_to: string
          ranked_count: number
          run_at: string
          run_by: string
          threshold_computed: number | null
          threshold_used: number | null
        }
        ComputedFields: never
        Insert: {
          eligibility_floor?: number | null
          evaluated_count?: number | null
          id?: never
          kind: string
          members_recorded?: boolean
          membership_cutoff?: string | null
          name: string
          percent_used?: number | null
          period_from: string
          period_to: string
          ranked_count: number
          run_at?: string
          run_by: string
          threshold_computed?: number | null
          threshold_used?: number | null
        }
        Update: {
          eligibility_floor?: number | null
          evaluated_count?: number | null
          id?: never
          kind?: string
          members_recorded?: boolean
          membership_cutoff?: string | null
          name?: string
          percent_used?: number | null
          period_from?: string
          period_to?: string
          ranked_count?: number
          run_at?: string
          run_by?: string
          threshold_computed?: number | null
          threshold_used?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "role_evaluations_run_by_fkey"
            columns: ["run_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "role_evaluations_run_by_fkey"
            columns: ["run_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_evaluations_run_by_fkey"
            columns: ["run_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      role_history: {
        Row: {
          actor_kind: string
          changed_by: string | null
          created_at: string
          from_role: string
          from_status: Database["public"]["Enums"]["member_status"] | null
          id: number
          member_id: string
          reason: string
          to_role: string
          to_status: Database["public"]["Enums"]["member_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_kind: string
          changed_by?: string | null
          created_at?: string
          from_role: string
          from_status?: Database["public"]["Enums"]["member_status"] | null
          id?: never
          member_id: string
          reason: string
          to_role: string
          to_status?: Database["public"]["Enums"]["member_status"] | null
        }
        Update: {
          actor_kind?: string
          changed_by?: string | null
          created_at?: string
          from_role?: string
          from_status?: Database["public"]["Enums"]["member_status"] | null
          id?: never
          member_id?: string
          reason?: string
          to_role?: string
          to_status?: Database["public"]["Enums"]["member_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "role_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "role_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_history_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "role_history_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_history_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          id: Database["public"]["Enums"]["member_role"]
          level: number
          name: string
        }
        ComputedFields: never
        Insert: {
          id: Database["public"]["Enums"]["member_role"]
          level: number
          name: string
        }
        Update: {
          id?: Database["public"]["Enums"]["member_role"]
          level?: number
          name?: string
        }
        Relationships: []
      }
      task_activity: {
        Row: {
          actor_id: string | null
          assignment_id: number | null
          created_at: string
          details: NonNullable<Json>
          from_status: Database["public"]["Enums"]["task_status"] | null
          id: number
          kind: string
          note: string | null
          occurred_at: string
          task_id: number
          to_status: Database["public"]["Enums"]["task_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          assignment_id?: number | null
          created_at?: string
          details?: NonNullable<Json>
          from_status?: Database["public"]["Enums"]["task_status"] | null
          id?: never
          kind: string
          note?: string | null
          occurred_at?: string
          task_id: number
          to_status?: Database["public"]["Enums"]["task_status"] | null
        }
        Update: {
          actor_id?: string | null
          assignment_id?: number | null
          created_at?: string
          details?: NonNullable<Json>
          from_status?: Database["public"]["Enums"]["task_status"] | null
          id?: never
          kind?: string
          note?: string | null
          occurred_at?: string
          task_id?: number
          to_status?: Database["public"]["Enums"]["task_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "task_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "task_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_activity_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "task_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_activity_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "task_activity_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          end_note: string | null
          end_reason: string | null
          ended_at: string | null
          id: number
          member_id: string
          task_id: number
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          end_note?: string | null
          end_reason?: string | null
          ended_at?: string | null
          id?: never
          member_id: string
          task_id: number
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          end_note?: string | null
          end_reason?: string | null
          ended_at?: string | null
          id?: never
          member_id?: string
          task_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "task_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "task_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "task_assignments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "task_assignments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_candidates: {
        Row: {
          assignment_id: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: number
          joined_at: string
          member_id: string
          status: string
          task_id: number
        }
        ComputedFields: never
        Insert: {
          assignment_id?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: never
          joined_at?: string
          member_id: string
          status?: string
          task_id: number
        }
        Update: {
          assignment_id?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: never
          joined_at?: string
          member_id?: string
          status?: string
          task_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "task_candidates_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "task_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "task_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_candidates_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_candidates_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "task_candidates_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_candidates_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_candidates_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "task_candidates_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_difficulty_levels: {
        Row: {
          base_points: number
          glyph: string | null
          kind: string
          label: string
          level: number
        }
        ComputedFields: never
        Insert: {
          base_points: number
          glyph?: string | null
          kind: string
          label: string
          level: number
        }
        Update: {
          base_points?: number
          glyph?: string | null
          kind?: string
          label?: string
          level?: number
        }
        Relationships: []
      }
      task_evaluations: {
        Row: {
          assignment_id: number
          created_at: string
          difficulty: number
          evaluated_at: string
          evaluated_by: string | null
          id: number
          note: string
          outcome: string
          points: number
          rating: number
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          source: string
          task_id: number
        }
        ComputedFields: never
        Insert: {
          assignment_id: number
          created_at?: string
          difficulty: number
          evaluated_at?: string
          evaluated_by?: string | null
          id?: never
          note: string
          outcome: string
          points: number
          rating: number
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          source?: string
          task_id: number
        }
        Update: {
          assignment_id?: number
          created_at?: string
          difficulty?: number
          evaluated_at?: string
          evaluated_by?: string | null
          id?: never
          note?: string
          outcome?: string
          points?: number
          rating?: number
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          source?: string
          task_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "task_evaluations_assignment_id_task_id_fkey"
            columns: ["assignment_id", "task_id"]
            isOneToOne: false
            referencedRelation: "task_assignments"
            referencedColumns: ["id", "task_id"]
          },
          {
            foreignKeyName: "task_evaluations_evaluated_by_fkey"
            columns: ["evaluated_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "task_evaluations_evaluated_by_fkey"
            columns: ["evaluated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_evaluations_evaluated_by_fkey"
            columns: ["evaluated_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_evaluations_reversed_by_fkey"
            columns: ["reversed_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "task_evaluations_reversed_by_fkey"
            columns: ["reversed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_evaluations_reversed_by_fkey"
            columns: ["reversed_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_evaluations_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "task_evaluations_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignment_mode?: string | null
          audience?: string | null
          campaign_id?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          description?: string | null
          difficulty?: number | null
          duplicated_from_task_id?: number | null
          group_id: number
          id?: never
          kind?: string
          link_label?: string | null
          link_url?: string | null
          links?: NonNullable<Json>
          min_level?: number
          parent_task_id?: number | null
          queue_closed_at?: string | null
          queue_opened_at?: string | null
          rating?: number | null
          returned_to_progress_at?: string | null
          review_round?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          submitted_at?: string | null
          title: string
          type?: string | null
          unfulfilled_at?: string | null
          updated_at?: string
        }
        Update: {
          assignment_mode?: string | null
          audience?: string | null
          campaign_id?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          description?: string | null
          difficulty?: number | null
          duplicated_from_task_id?: number | null
          group_id?: number
          id?: never
          kind?: string
          link_label?: string | null
          link_url?: string | null
          links?: NonNullable<Json>
          min_level?: number
          parent_task_id?: number | null
          queue_closed_at?: string | null
          queue_opened_at?: string | null
          rating?: number | null
          returned_to_progress_at?: string | null
          review_round?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          submitted_at?: string | null
          title?: string
          type?: string | null
          unfulfilled_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "my_points"
            referencedColumns: ["member_id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_duplicated_from_task_id_fkey"
            columns: ["duplicated_from_task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "tasks_duplicated_from_task_id_fkey"
            columns: ["duplicated_from_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "task_queue_summary"
            referencedColumns: ["task_id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      my_points: {
        Row: {
          member_id: string
          points: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      profiles_contact: {
        Row: {
          email: string | null
          id: string | null
          phone: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      profiles_directory: {
        Row: {
          avatar_color: string | null
          board_title: string | null
          created_at: string
          full_name: string
          id: string
          joined_at: string | null
          nickname: string | null
          role: Database["public"]["Enums"]["member_role"]
          status: Database["public"]["Enums"]["member_status"]
          university: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_color?: string | null
          board_title?: never
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          joined_at?: string | null
          nickname?: string | null
          role?: Database["public"]["Enums"]["member_role"] | null
          status?: Database["public"]["Enums"]["member_status"] | null
          university?: string | null
        }
        Update: {
          avatar_color?: string | null
          board_title?: never
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          joined_at?: string | null
          nickname?: string | null
          role?: Database["public"]["Enums"]["member_role"] | null
          status?: Database["public"]["Enums"]["member_status"] | null
          university?: string | null
        }
        Relationships: []
      }
      task_queue_summary: {
        Row: {
          my_position: number | null
          pending_count: number | null
          task_id: number
        }
        ComputedFields: never
        Insert: {
          my_position?: never
          pending_count?: never
          task_id?: number | null
        }
        Update: {
          my_position?: never
          pending_count?: never
          task_id?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      acknowledge_privacy_notice: {
        Args: { p_version: string }
        Returns: {
          acknowledged_at: string
          member_id: string
          notice_version: string
        }
        SetofOptions: {
          from: "*"
          to: "privacy_notice_acknowledgements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_group_member: {
        Args: { p_group_id: number; p_member_id: string }
        Returns: {
          created_at: string
          group_id: number
          group_role: string
          member_id: string
          position_title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "group_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      adherence_message_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          answered_count: number
          eligible_count: number
        }[]
      }
      announcement_feed: {
        Args: {
          p_as_of?: string
          p_group_id?: number
          p_limit?: number
          p_offset?: number
          p_preferred?: boolean
        }
        Returns: {
          approval_status: string
          as_of: string
          audience: string
          body: string
          created_by: string
          deadline: string
          expired: boolean
          group_id: number
          id: number
          links: Json
          min_level: number
          pinned: boolean
          priority: Database["public"]["Enums"]["announce_priority"]
          published_at: string
          read_at: string
          rejection_reason: string
          title: string
          total: number
        }[]
      }
      announcement_feed_summary: {
        Args: { p_group_id?: number; p_preferred?: boolean }
        Returns: {
          critical_id: number
          everything: number
          preferred: number
          unread: number
        }[]
      }
      announcement_readers: {
        Args: { p_announcement_id: number }
        Returns: {
          member_id: string
          read_at: string
        }[]
      }
      answer_adherence_message: {
        Args: { p_version: number }
        Returns: {
          created_at: string
          member_id: string
          read_at: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "adherence_message_reads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      apply_to_group: {
        Args: { p_group_id: number; p_note?: string }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          group_id: number
          id: number
          member_id: string
          note: string | null
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "group_applications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approval_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          created_by: string
          group_id: number
          id: number
          kind: string
          starts_at: string
          title: string
        }[]
      }
      approve_announcement: {
        Args: { p_id: number }
        Returns: {
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          audience: string
          body: string
          code: string | null
          created_by: string | null
          deadline: string
          event_id: number | null
          form_id: number | null
          form_instance_id: number | null
          form_label: string | null
          form_url: string | null
          from_event: boolean
          group_id: number
          has_code: boolean
          id: number
          kind: string
          links: NonNullable<Json>
          min_level: number
          pinned: boolean
          priority: Database["public"]["Enums"]["announce_priority"]
          published_at: string
          rejection_reason: string | null
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "announcements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_completed_work_request: {
        Args: {
          p_campaign_id?: number
          p_description?: string
          p_difficulty: number
          p_group_id?: number
          p_link_label?: string
          p_link_url?: string
          p_links?: Json
          p_note: string
          p_rating: number
          p_request_id: number
          p_title?: string
        }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string
          group_id: number
          id: number
          requester_id: string
          status: string
          task_id: number | null
        }
        SetofOptions: {
          from: "*"
          to: "completed_work_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_event: {
        Args: {
          p_id: number
          p_presence_difficulty?: number
          p_presence_rating?: number
        }
        Returns: {
          all_day: boolean
          announce_on_approval: boolean
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          group_id: number
          id: number
          location: string | null
          min_level: number
          rejection_reason: string | null
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      archive_form: {
        Args: { p_form_id: number }
        Returns: {
          archived_at: string | null
          created_at: string
          created_by: string
          description: string | null
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "forms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      archive_group: {
        Args: { p_group_id: number }
        Returns: {
          accepts_applications: boolean
          application_form_label: string | null
          application_form_url: string | null
          application_level: number | null
          automatic_membership: boolean
          category: string
          color: string | null
          competes_in_cup: boolean
          counts_toward_parent_cup: boolean
          created_at: string
          created_by: string | null
          id: number
          is_organization: boolean
          is_private: boolean
          manager_title: string | null
          min_level: number
          name: string
          parent_id: number | null
          path: number[]
          responsible_title: string | null
          shared_work_visibility: boolean
          short: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "groups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assign_task_executor: {
        Args: { p_member_id: string; p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      auth_in_group: { Args: { g: number }; Returns: boolean }
      auth_is_member: { Args: Record<PropertyKey, never>; Returns: boolean }
      auth_level: { Args: Record<PropertyKey, never>; Returns: number }
      auth_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["member_role"]
      }
      campaign_report: {
        Args: { p_campaign_id: number; p_from?: string; p_to?: string }
        Returns: {
          full_name: string
          member_id: string
          nickname: string
          points: number
          tasks_completed: number
        }[]
      }
      campaign_totals: {
        Args: { p_campaign_id: number; p_from?: string; p_to?: string }
        Returns: {
          points_total: number
          tasks_completed: number
          tasks_total: number
        }[]
      }
      can_evaluate_task: { Args: { p_task_id: number }; Returns: boolean }
      can_manage_task: { Args: { p_task_id: number }; Returns: boolean }
      can_manage_tasks: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_read_all_tasks: { Args: Record<PropertyKey, never>; Returns: boolean }
      cancel_event: {
        Args: { p_event_id: number; p_reason: string }
        Returns: {
          all_day: boolean
          announce_on_approval: boolean
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          group_id: number
          id: number
          location: string | null
          min_level: number
          rejection_reason: string | null
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cancel_task: {
        Args: { p_reason: string; p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_email_digests: {
        Args: { p_limit: number }
        Returns: {
          attempt: number
          digest_id: number
          email: string
          items: Json
          member_name: string
          unread_count: number
        }[]
      }
      claim_push_deliveries: {
        Args: { p_limit: number }
        Returns: {
          attempt: number
          body: string
          delivery_id: number
          link: string
          notification_id: number
          title: string
          token: string
        }[]
      }
      complete_task_review: {
        Args: {
          p_difficulty: number
          p_note: string
          p_rating: number
          p_task_id: number
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      complete_umbrella_task: {
        Args: { p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      completed_task_executors: {
        Args: { p_group_id: number }
        Returns: {
          avatar_color: string
          full_name: string
          member_id: string
          nickname: string
        }[]
      }
      completed_task_groups: {
        Args: { p_executor_id: string }
        Returns: {
          id: number
          min_level: number
          name: string
          path: number[]
        }[]
      }
      create_campaign: {
        Args: { p_group_id: number; p_name: string }
        Returns: {
          created_at: string
          created_by: string
          group_id: number
          id: number
          is_active: boolean
          name: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "campaigns"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_completed_task: {
        Args: {
          p_campaign_id?: number
          p_description: string
          p_difficulty?: number
          p_executor_id: string
          p_group_id: number
          p_link_label?: string
          p_link_url?: string
          p_links?: Json
          p_note?: string
          p_rating?: number
          p_title: string
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_completed_tasks: {
        Args: {
          p_campaign_id?: number
          p_copies?: number
          p_description: string
          p_difficulty?: number
          p_executor_ids: string[]
          p_group_id: number
          p_links?: Json
          p_note?: string
          p_rating?: number
          p_title: string
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_completed_work_request: {
        Args: { p_description: string; p_group_id: number }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string
          group_id: number
          id: number
          requester_id: string
          status: string
          task_id: number | null
        }
        SetofOptions: {
          from: "*"
          to: "completed_work_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_event: {
        Args: {
          p_all_day?: boolean
          p_announce?: boolean
          p_campaign_id?: number
          p_capacity?: number
          p_description?: string
          p_ends_at?: string
          p_group_id: number
          p_location?: string
          p_min_level?: number
          p_presence_difficulty?: number
          p_presence_form_id?: number
          p_presence_rating?: number
          p_starts_at: string
          p_title: string
          p_type: string
        }
        Returns: {
          all_day: boolean
          announce_on_approval: boolean
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          group_id: number
          id: number
          location: string | null
          min_level: number
          rejection_reason: string | null
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_form: {
        Args: {
          p_description: string
          p_group_id?: number
          p_instance_mode: string
          p_min_level: number
          p_questions: Json
          p_title: string
        }
        Returns: {
          archived_at: string | null
          created_at: string
          created_by: string
          description: string | null
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "forms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_group: {
        Args: {
          p_category: string
          p_color?: string
          p_is_private?: boolean
          p_manager_id?: string
          p_min_level?: number
          p_name: string
          p_parent_id?: number
          p_short?: string
        }
        Returns: {
          accepts_applications: boolean
          application_form_label: string | null
          application_form_url: string | null
          application_level: number | null
          automatic_membership: boolean
          category: string
          color: string | null
          competes_in_cup: boolean
          counts_toward_parent_cup: boolean
          created_at: string
          created_by: string | null
          id: number
          is_organization: boolean
          is_private: boolean
          manager_title: string | null
          min_level: number
          name: string
          parent_id: number | null
          path: number[]
          responsible_title: string | null
          shared_work_visibility: boolean
          short: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "groups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_resource: {
        Args: {
          p_description?: string
          p_form_id?: number
          p_group_id: number
          p_min_level?: number
          p_title: string
          p_url?: string
        }
        Returns: {
          created_at: string
          created_by: string
          description: string | null
          form_instance_id: number | null
          group_id: number
          id: number
          min_level: number
          title: string
          updated_at: string
          url: string | null
        }
        SetofOptions: {
          from: "*"
          to: "resources"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_task: {
        Args: {
          p_assignment_mode: string
          p_audience: string
          p_campaign_id?: number
          p_deadline: string
          p_description: string
          p_executor_id?: string
          p_group_id?: number
          p_kind?: string
          p_link_label?: string
          p_link_url?: string
          p_links?: Json
          p_min_level?: number
          p_parent_task_id?: number
          p_title: string
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_tasks: {
        Args: {
          p_assignment_mode: string
          p_audience: string
          p_campaign_id?: number
          p_copies?: number
          p_deadline: string
          p_description: string
          p_executor_ids?: string[]
          p_group_id?: number
          p_kind?: string
          p_links?: Json
          p_min_level?: number
          p_parent_task_id?: number
          p_title: string
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      deal_code_for_edit: {
        Args: { p_announcement_id: number }
        Returns: string
      }
      deal_code_reveal_count: {
        Args: { p_announcement_id: number }
        Returns: number
      }
      decide_group_application: {
        Args: { p_accept: boolean; p_application_id: number; p_note?: string }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          group_id: number
          id: number
          member_id: string
          note: string | null
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "group_applications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_campaign: { Args: { p_campaign_id: number }; Returns: Json }
      delete_event: { Args: { p_event_id: number }; Returns: Json }
      delete_form: {
        Args: { p_form_id: number }
        Returns: {
          archived_at: string | null
          created_at: string
          created_by: string
          description: string | null
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "forms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_form_instance_responses: {
        Args: { p_instance_id: number }
        Returns: {
          answers_stopped_at: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          form_id: number
          group_id: number | null
          id: number
          label: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "form_instances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_group: {
        Args: { p_group_id: number; p_mode: string }
        Returns: Json
      }
      delete_member: { Args: { p_member_id: string }; Returns: Json }
      delete_resource: {
        Args: { p_resource_id: number }
        Returns: {
          created_at: string
          created_by: string
          description: string | null
          form_instance_id: number | null
          group_id: number
          id: number
          min_level: number
          title: string
          updated_at: string
          url: string | null
        }
        SetofOptions: {
          from: "*"
          to: "resources"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_task: {
        Args: { p_task_id: number; p_with_points?: boolean }
        Returns: Json
      }
      department_cup: {
        Args: { p_campaign_id?: number; p_from?: string; p_to?: string }
        Returns: {
          group_id: number
          members: number
          name: string
          points: number
        }[]
      }
      duplicate_form: {
        Args: { p_form_id: number; p_group_id?: number }
        Returns: {
          archived_at: string | null
          created_at: string
          created_by: string
          description: string | null
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "forms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      duplicate_task: {
        Args: { p_deadline: string; p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      express_task_interest: {
        Args: { p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      form_instance_list: {
        Args: { p_form_id?: number; p_group_id?: number }
        Returns: {
          answers_stopped_at: string
          closed_at: string
          created_at: string
          dated_at: string
          form_archived_at: string
          form_id: number
          form_title: string
          group_id: number
          instance_id: number
          instance_mode: string
          item_id: number
          item_kind: string
          label: string
          response_count: number
        }[]
      }
      form_instance_results: { Args: { p_instance_id: number }; Returns: Json }
      form_instance_view: { Args: { p_instance_id: number }; Returns: Json }
      form_responses_export: {
        Args: { p_form_id: number; p_instance_id?: number }
        Returns: Json
      }
      form_states: {
        Args: Record<PropertyKey, never>
        Returns: {
          form_id: number
          in_use: boolean
          locked: boolean
          places: Json
        }[]
      }
      give_presence_code: {
        Args: { p_code: string; p_event_id: number }
        Returns: Json
      }
      give_up_task: {
        Args: { p_reason: string; p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      group_archive_preview: { Args: { p_group_id: number }; Returns: Json }
      group_coordination: {
        Args: { p_group_id: number }
        Returns: {
          full_name: string
          group_role: string
          member_id: string
          nickname: string
          position_title: string
        }[]
      }
      group_delete_preview: { Args: { p_group_id: number }; Returns: Json }
      group_roster: {
        Args: { p_group_id?: number }
        Returns: {
          group_id: number
          group_role: string
          joined_at: string
          member_id: string
          position_title: string
          source: string
        }[]
      }
      import_member: {
        Args: {
          p_email: string
          p_full_name: string
          p_imported_by: string
          p_joined_at: string
          p_phone: string
          p_placements: Json
          p_problems: string[]
          p_role: Database["public"]["Enums"]["member_role"]
          p_sheet_row: number
          p_user_id: string
        }
        Returns: Json
      }
      import_member_lookup: {
        Args: { p_emails: string[] }
        Returns: {
          email: string
          imported: boolean
          member_id: string
          orphan_user_id: string
        }[]
      }
      leadership_filter_work: {
        Args: Record<PropertyKey, never>
        Returns: {
          campaign_id: number
          group_id: number
        }[]
      }
      leadership_leaderboard: {
        Args: {
          p_campaign_id?: number
          p_from?: string
          p_group_id?: number
          p_preferred?: boolean
          p_to?: string
        }
        Returns: {
          full_name: string
          member_id: string
          nickname: string
          points: number
          rank: number
        }[]
      }
      leadership_member_tasks: {
        Args: { p_from?: string; p_member_id: string; p_to?: string }
        Returns: {
          assigned_at: string
          assigned_by: string
          assignment_end_note: string
          assignment_end_reason: string
          assignment_ended_at: string
          assignment_id: number
          assignment_mode: string
          audience: string
          campaign_id: number
          campaign_name: string
          cancel_reason: string
          cancelled_at: string
          completed_at: string
          completed_late: boolean
          deadline: string
          description: string
          difficulty: number
          duplicated_from_task_id: number
          evaluation_history: Json
          group_id: number
          group_name: string
          is_overdue: boolean
          link_label: string
          link_url: string
          links: Json
          member_id: string
          min_level: number
          parent_task_id: number
          parent_task_title: string
          queue_closed_at: string
          queue_opened_at: string
          rating: number
          returned_to_progress_at: string
          review_round: number
          started_at: string
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string
          subtasks: Json
          task_created_at: string
          task_created_by: string
          task_id: number
          task_kind: string
          title: string
          unfulfilled_at: string
          updated_at: string
        }[]
      }
      managed_work_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: number
          min_level: number
          name: string
          path: number[]
          status: string
        }[]
      }
      mark_all_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mark_notifications_read_for: {
        Args: { p_subject: string }
        Returns: number
      }
      mark_release_notes_seen: { Args: { p_through: string }; Returns: string }
      mark_task_unfulfilled: {
        Args: {
          p_difficulty: number
          p_note: string
          p_rating: number
          p_task_id: number
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      member_card: {
        Args: { p_member_id: string }
        Returns: {
          avatar_color: string
          board_title: string
          full_name: string
          joined_at: string
          member_id: string
          memberships: Json
          nickname: string
          other_memberships: number
          primary_group_color: string
          primary_group_id: number
          primary_group_name: string
          role: Database["public"]["Enums"]["member_role"]
          university: string
        }[]
      }
      member_contacts: {
        Args: { p_ids?: string[] }
        Returns: {
          email: string
          id: string
          phone: string
        }[]
      }
      member_delete_preview: { Args: { p_member_id: string }; Returns: Json }
      member_level: { Args: { p_member: string }; Returns: number }
      my_adherence_message: {
        Args: Record<PropertyKey, never>
        Returns: {
          answered: boolean
          body: string
          link_label: string
          link_url: string
          title: string
          version: number
        }[]
      }
      my_capabilities: {
        Args: Record<PropertyKey, never>
        Returns: {
          administer: boolean
          create_top_level_groups: boolean
          manage_deals: boolean
          manage_deals_team: boolean
          manage_roles: boolean
          manage_tasks: boolean
          manages_any_group: boolean
          pick_deals_coordinator: boolean
          provision_members: boolean
          see_directory: boolean
          see_leadership: boolean
        }[]
      }
      my_group_preferences: {
        Args: Record<PropertyKey, never>
        Returns: {
          group_id: number
          locked: string
          selected: boolean
        }[]
      }
      my_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          automatic: boolean
          category: string
          color: string
          explicit: boolean
          group_role: string
          id: number
          is_organization: boolean
          min_level: number
          name: string
          path: number[]
          short: string
          status: string
        }[]
      }
      my_managed_task_ids: {
        Args: Record<PropertyKey, never>
        Returns: {
          task_id: number
        }[]
      }
      my_role_evaluation_standing: {
        Args: { p_kind: string }
        Returns: {
          since: string
          task_points: number
          threshold: number
        }[]
      }
      my_unread_announcements_count: {
        Args: { p_kind?: string }
        Returns: number
      }
      notify_email_delivery_problem: {
        Args: {
          p_delivery_id: string
          p_email: string
          p_event: string
          p_reason?: string
        }
        Returns: number
      }
      pending_request_decisions: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          description: string
          group_id: number
          group_name: string
          id: number
          requester_id: string
          requester_name: string
          requester_nickname: string
        }[]
      }
      presence_code: { Args: { p_event_id: number }; Returns: Json }
      preview_event_presence_points: {
        Args: { p_difficulty: number; p_event_id: number; p_rating: number }
        Returns: Json
      }
      preview_task_update: {
        Args: {
          p_assignment_mode: string
          p_audience: string
          p_campaign_id: number
          p_deadline: string
          p_description: string
          p_group_id: number
          p_link_label?: string
          p_link_url?: string
          p_links?: Json
          p_min_level?: number
          p_task_id: number
          p_title: string
          p_updated_at?: string
        }
        Returns: {
          consequence: string
          member_id: string
        }[]
      }
      privacy_acknowledgement_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          acknowledged_at: string
          member_id: string
          notice_version: string
        }[]
      }
      promotion_threshold_in_force: {
        Args: { p_kind: string }
        Returns: number
      }
      provision_group_refusal: {
        Args: {
          p_group_ids: number[]
          p_role: Database["public"]["Enums"]["member_role"]
        }
        Returns: {
          group_id: number
          reason: string
        }[]
      }
      provision_profile: {
        Args: {
          p_appointed_by?: string
          p_email: string
          p_full_name: string
          p_group_ids?: number[]
          p_joined_at?: string
          p_role?: Database["public"]["Enums"]["member_role"]
          p_user_id: string
        }
        Returns: string
      }
      rating_mult: { Args: { r: number }; Returns: number }
      record_invitation_sent: { Args: { p_member_id: string }; Returns: string }
      reject_announcement: {
        Args: { p_id: number; p_reason: string }
        Returns: {
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          audience: string
          body: string
          code: string | null
          created_by: string | null
          deadline: string
          event_id: number | null
          form_id: number | null
          form_instance_id: number | null
          form_label: string | null
          form_url: string | null
          from_event: boolean
          group_id: number
          has_code: boolean
          id: number
          kind: string
          links: NonNullable<Json>
          min_level: number
          pinned: boolean
          priority: Database["public"]["Enums"]["announce_priority"]
          published_at: string
          rejection_reason: string | null
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "announcements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_completed_work_request: {
        Args: { p_note: string; p_request_id: number }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string
          group_id: number
          id: number
          requester_id: string
          status: string
          task_id: number | null
        }
        SetofOptions: {
          from: "*"
          to: "completed_work_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_event: {
        Args: { p_id: number; p_reason: string }
        Returns: {
          all_day: boolean
          announce_on_approval: boolean
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          group_id: number
          id: number
          location: string | null
          min_level: number
          rejection_reason: string | null
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_promotion_candidate: {
        Args: { p_candidate_id: number; p_reason: string }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          id: number
          member_id: string
          reason: string | null
          role_evaluation_id: number | null
          task_points: number
          tenure_since: string
          threshold_used: number
        }
        SetofOptions: {
          from: "*"
          to: "promotion_candidates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_event_presence: {
        Args: { p_event_id: number; p_member_id: string }
        Returns: Json
      }
      remove_group_member: {
        Args: { p_group_id: number; p_member_id: string }
        Returns: {
          created_at: string
          group_id: number
          group_role: string
          member_id: string
          position_title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "group_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reopen_presence_form: {
        Args: { p_event_id: number }
        Returns: {
          created_at: string
          difficulty: number | null
          event_id: number
          form_instance_id: number
          form_open_until: string
          form_reopened_at: string | null
          points_set_by: string | null
          rating: number | null
          started_at: string | null
          stopped_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "event_presence"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reopen_task: {
        Args: { p_reason: string; p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_invitation_allowed: {
        Args: { p_email: string; p_ip_hash: string }
        Returns: string
      }
      request_origins: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: number
          name: string
          path: number[]
        }[]
      }
      resource_list: {
        Args: { p_group_id?: number; p_preferred?: boolean }
        Returns: {
          answered: boolean
          answers_stopped_at: string
          can_manage: boolean
          can_read_responses: boolean
          created_at: string
          created_by: string
          description: string
          form_id: number
          form_instance_id: number
          form_title: string
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
          url: string
        }[]
      }
      resume_form_answers: {
        Args: { p_instance_id: number }
        Returns: {
          answers_stopped_at: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          form_id: number
          group_id: number | null
          id: number
          label: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "form_instances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      return_task_to_progress: {
        Args: { p_note: string; p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reveal_deal_code: { Args: { p_announcement_id: number }; Returns: string }
      role_evaluation_ranking: {
        Args: { p_role_evaluation_id: number }
        Returns: {
          evaluated_count: number
          inside: boolean
          line: number
          listable: boolean
          member_id: string
          rank: number
          ranked: boolean
          ranked_count: number
          role: Database["public"]["Enums"]["member_role"]
          share_size: number
          task_points: number
        }[]
      }
      run_role_evaluation: {
        Args: {
          p_cutoff?: string
          p_floor: number
          p_from: string
          p_kind: string
          p_name: string
          p_percent: number
          p_to: string
        }
        Returns: {
          candidates: number
          retention_signals: number
          role_evaluation_id: number
        }[]
      }
      select_task_candidate: {
        Args: {
          p_candidate_id: number
          p_close_remaining: boolean
          p_task_id: number
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_form_response: {
        Args: {
          p_answers: Json
          p_instance_id: number
          p_via_id: number
          p_via_kind: string
        }
        Returns: {
          created_at: string
          groups_at: number[] | null
          id: number
          instance_id: number
          member_id: string
          role_at: Database["public"]["Enums"]["member_role"]
          sent_at: string
          via_announcement_id: number | null
          via_label: string | null
          via_resource_id: number | null
        }
        SetofOptions: {
          from: "*"
          to: "form_responses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_adherence_message: {
        Args: {
          p_ask_again: boolean
          p_body: string
          p_link_label: string
          p_link_url: string
          p_title: string
        }
        Returns: {
          body: string | null
          created_at: string
          id: number
          link_label: string | null
          link_url: string | null
          title: string | null
          updated_at: string
          updated_by: string | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "adherence_message"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_assignment_team_member: {
        Args: { p_assignment: string; p_member_id: string; p_team_role: string }
        Returns: {
          assignment: string
          member_id: string
          set_at: string
          set_by: string | null
          team_role: string
        }
        SetofOptions: {
          from: "*"
          to: "assignment_team"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_campaign_active: {
        Args: { p_active: boolean; p_campaign_id: number }
        Returns: {
          created_at: string
          created_by: string
          group_id: number
          id: number
          is_active: boolean
          name: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "campaigns"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_eligibility_floor: {
        Args: { p_points: number }
        Returns: {
          activ_percent: number
          created_at: string
          eligibility_floor: number | null
          id: number
          membership_cutoff: string | null
          points_start_date: string | null
          updated_at: string
          updated_by: string | null
          vot_percent: number
        }
        SetofOptions: {
          from: "*"
          to: "evaluation_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_evaluation_percent: {
        Args: { p_kind: string; p_percent: number }
        Returns: {
          changed_at: string
          changed_by: string | null
          field: string
          from_date: string | null
          from_value: number | null
          id: number
          kind: string | null
          promotion_rule_id: number | null
          role_evaluation_id: number | null
          source: string
          to_date: string | null
          to_value: number | null
        }
        SetofOptions: {
          from: "*"
          to: "promotion_threshold_changes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_event_presence: {
        Args: {
          p_difficulty?: number
          p_event_id: number
          p_form_id: number
          p_rating?: number
        }
        Returns: {
          created_at: string
          difficulty: number | null
          event_id: number
          form_instance_id: number
          form_open_until: string
          form_reopened_at: string | null
          points_set_by: string | null
          rating: number | null
          started_at: string | null
          stopped_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "event_presence"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_event_presence_points: {
        Args: {
          p_difficulty: number
          p_event_id: number
          p_rating: number
          p_reason: string
          p_reopen_form?: boolean
        }
        Returns: Json
      }
      set_event_rsvp: {
        Args: { p_event_id: number; p_status: string }
        Returns: {
          checked_in: boolean | null
          event_id: number
          member_id: string
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "event_attendance"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_group_private: {
        Args: { p_group_id: number; p_is_private: boolean }
        Returns: {
          accepts_applications: boolean
          application_form_label: string | null
          application_form_url: string | null
          application_level: number | null
          automatic_membership: boolean
          category: string
          color: string | null
          competes_in_cup: boolean
          counts_toward_parent_cup: boolean
          created_at: string
          created_by: string | null
          id: number
          is_organization: boolean
          is_private: boolean
          manager_title: string | null
          min_level: number
          name: string
          parent_id: number | null
          path: number[]
          responsible_title: string | null
          shared_work_visibility: boolean
          short: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "groups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_group_role: {
        Args: {
          p_group_id: number
          p_group_role: string
          p_member_id: string
          p_position_title?: string
        }
        Returns: {
          created_at: string
          group_id: number
          group_role: string
          member_id: string
          position_title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "group_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_member_role: {
        Args: {
          p_member_id: string
          p_reason?: string
          p_replacement_id?: string
          p_role: Database["public"]["Enums"]["member_role"]
        }
        Returns: {
          avatar_color: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          invited_at: string | null
          joined_at: string | null
          nickname: string | null
          phone: string | null
          role: Database["public"]["Enums"]["member_role"]
          status: Database["public"]["Enums"]["member_status"]
          university: string | null
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_member_status: {
        Args: {
          p_member_id: string
          p_reason?: string
          p_replacement_id?: string
          p_status: Database["public"]["Enums"]["member_status"]
        }
        Returns: {
          avatar_color: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          invited_at: string | null
          joined_at: string | null
          nickname: string | null
          phone: string | null
          role: Database["public"]["Enums"]["member_role"]
          status: Database["public"]["Enums"]["member_status"]
          university: string | null
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_membership_cutoff: {
        Args: { p_date: string }
        Returns: {
          activ_percent: number
          created_at: string
          eligibility_floor: number | null
          id: number
          membership_cutoff: string | null
          points_start_date: string | null
          updated_at: string
          updated_by: string | null
          vot_percent: number
        }
        SetofOptions: {
          from: "*"
          to: "evaluation_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_org_setting: {
        Args: { p_key: string; p_value: string }
        Returns: {
          created_at: string
          key: string
          updated_at: string
          updated_by: string | null
          value: string | null
        }
        SetofOptions: {
          from: "*"
          to: "org_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_points_start_date: {
        Args: { p_date: string }
        Returns: {
          activ_percent: number
          created_at: string
          eligibility_floor: number | null
          id: number
          membership_cutoff: string | null
          points_start_date: string | null
          updated_at: string
          updated_by: string | null
          vot_percent: number
        }
        SetofOptions: {
          from: "*"
          to: "evaluation_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_promotion_threshold: {
        Args: { p_kind: string; p_threshold: number }
        Returns: {
          created_at: string
          kind: string
          threshold: number | null
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "promotion_thresholds"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_task_queue: {
        Args: { p_open: boolean; p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_unselected_groups: {
        Args: { p_group_ids: number[] }
        Returns: number[]
      }
      settle_email_digest: {
        Args: {
          p_attempt: number
          p_error?: string
          p_id: number
          p_outcome: string
          p_provider_id?: string
        }
        Returns: string
      }
      settle_push_delivery: {
        Args: {
          p_attempt: number
          p_error?: string
          p_id: number
          p_outcome: string
        }
        Returns: string
      }
      simulate_role_evaluation: {
        Args: {
          p_cutoff?: string
          p_floor: number
          p_from: string
          p_kind: string
          p_percent: number
          p_to: string
        }
        Returns: {
          evaluated_count: number
          inside: boolean
          line: number
          listable: boolean
          member_id: string
          rank: number
          ranked: boolean
          ranked_count: number
          role: Database["public"]["Enums"]["member_role"]
          share_size: number
          task_points: number
        }[]
      }
      start_task: {
        Args: { p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      stop_event_presence: {
        Args: { p_event_id: number }
        Returns: {
          created_at: string
          difficulty: number | null
          event_id: number
          form_instance_id: number
          form_open_until: string
          form_reopened_at: string | null
          points_set_by: string | null
          rating: number | null
          started_at: string | null
          stopped_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "event_presence"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      stop_form_answers: {
        Args: { p_instance_id: number }
        Returns: {
          answers_stopped_at: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          form_id: number
          group_id: number | null
          id: number
          label: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "form_instances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      submit_task_for_review: {
        Args: {
          p_link_label?: string
          p_link_url?: string
          p_note?: string
          p_task_id: number
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      task_delete_preview: { Args: { p_task_id: number }; Returns: Json }
      task_list: {
        Args: {
          p_campaign_id?: number
          p_finished?: boolean
          p_from?: string
          p_group_id?: number
          p_limit?: number
          p_list: string
          p_offset?: number
          p_preferred?: boolean
          p_search?: string
          p_sort?: string
          p_state?: string
          p_to?: string
        }
        Returns: {
          assignment_mode: string
          assignments: Json
          audience: string
          campaign_id: number
          completed_at: string
          deadline: string
          description: string
          duplicated_from_task_id: number
          evaluations: Json
          executor: Json
          group_id: number
          id: number
          kind: string
          links: Json
          min_level: number
          my_candidature: string
          parent_task_id: number
          queue_closed_at: string
          review_round: number
          status: Database["public"]["Enums"]["task_status"]
          submission: Json
          title: string
          total: number
        }[]
      }
      task_list_summary: {
        Args: { p_list: string }
        Returns: {
          campaign_id: number
          dated: boolean
          group_id: number
          late: boolean
          status: Database["public"]["Enums"]["task_status"]
          tasks: number
        }[]
      }
      unarchive_form: {
        Args: { p_form_id: number }
        Returns: {
          archived_at: string | null
          created_at: string
          created_by: string
          description: string | null
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "forms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      unarchive_group: {
        Args: { p_group_id: number }
        Returns: {
          accepts_applications: boolean
          application_form_label: string | null
          application_form_url: string | null
          application_level: number | null
          automatic_membership: boolean
          category: string
          color: string | null
          competes_in_cup: boolean
          counts_toward_parent_cup: boolean
          created_at: string
          created_by: string | null
          id: number
          is_organization: boolean
          is_private: boolean
          manager_title: string | null
          min_level: number
          name: string
          parent_id: number | null
          path: number[]
          responsible_title: string | null
          shared_work_visibility: boolean
          short: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "groups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      uninvited_members: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          full_name: string
          imported_at: string
          joined_at: string
          member_id: string
          memberships: Json
          phone: string
          primary_group_id: number
          primary_group_name: string
          problems: string[]
          role: Database["public"]["Enums"]["member_role"]
          sheet_row: number
        }[]
      }
      update_campaign: {
        Args: { p_campaign_id: number; p_name: string }
        Returns: {
          created_at: string
          created_by: string
          group_id: number
          id: number
          is_active: boolean
          name: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "campaigns"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_event: {
        Args: {
          p_all_day?: boolean
          p_campaign_id: number
          p_capacity: number
          p_description: string
          p_ends_at: string
          p_event_id: number
          p_group_id: number
          p_location: string
          p_min_level: number
          p_starts_at: string
          p_title: string
          p_type: string
        }
        Returns: {
          all_day: boolean
          announce_on_approval: boolean
          approval_decided_at: string | null
          approval_decided_by: string | null
          approval_status: string
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          capacity: number | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          group_id: number
          id: number
          location: string | null
          min_level: number
          rejection_reason: string | null
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_form: {
        Args: {
          p_description: string
          p_form_id: number
          p_group_id?: number
          p_instance_mode?: string
          p_min_level: number
          p_questions: Json
          p_title: string
        }
        Returns: {
          archived_at: string | null
          created_at: string
          created_by: string
          description: string | null
          group_id: number
          id: number
          instance_mode: string
          min_level: number
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "forms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_group: {
        Args: {
          p_accepts_applications: boolean
          p_application_form_label: string
          p_application_form_url: string
          p_application_level: number
          p_confirm_removals?: boolean
          p_group_id: number
          p_manager_title: string
          p_min_level: number
          p_name: string
          p_responsible_title: string
          p_shared_work_visibility: boolean
        }
        Returns: {
          accepts_applications: boolean
          application_form_label: string | null
          application_form_url: string | null
          application_level: number | null
          automatic_membership: boolean
          category: string
          color: string | null
          competes_in_cup: boolean
          counts_toward_parent_cup: boolean
          created_at: string
          created_by: string | null
          id: number
          is_organization: boolean
          is_private: boolean
          manager_title: string | null
          min_level: number
          name: string
          parent_id: number | null
          path: number[]
          responsible_title: string | null
          shared_work_visibility: boolean
          short: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "groups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_group_structure: {
        Args: {
          p_automatic_membership: boolean
          p_category: string
          p_color: string
          p_competes_in_cup: boolean
          p_confirm_removals?: boolean
          p_counts_toward_parent_cup: boolean
          p_group_id: number
          p_is_organization: boolean
          p_is_private: boolean
          p_min_level: number
          p_short: string
        }
        Returns: {
          accepts_applications: boolean
          application_form_label: string | null
          application_form_url: string | null
          application_level: number | null
          automatic_membership: boolean
          category: string
          color: string | null
          competes_in_cup: boolean
          counts_toward_parent_cup: boolean
          created_at: string
          created_by: string | null
          id: number
          is_organization: boolean
          is_private: boolean
          manager_title: string | null
          min_level: number
          name: string
          parent_id: number | null
          path: number[]
          responsible_title: string | null
          shared_work_visibility: boolean
          short: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "groups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_resource: {
        Args: {
          p_description: string
          p_form_id: number
          p_group_id: number
          p_min_level: number
          p_resource_id: number
          p_title: string
          p_url: string
        }
        Returns: {
          created_at: string
          created_by: string
          description: string | null
          form_instance_id: number | null
          group_id: number
          id: number
          min_level: number
          title: string
          updated_at: string
          url: string | null
        }
        SetofOptions: {
          from: "*"
          to: "resources"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_task: {
        Args: {
          p_accept_consequences?: boolean
          p_assignment_mode: string
          p_audience: string
          p_campaign_id: number
          p_deadline: string
          p_description: string
          p_group_id: number
          p_link_label?: string
          p_link_url?: string
          p_links?: Json
          p_min_level?: number
          p_task_id: number
          p_title: string
          p_updated_at?: string
        }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      visible_task_executors: {
        Args: { p_task_ids: number[] }
        Returns: {
          full_name: string
          is_current: boolean
          member_id: string
          nickname: string
          task_id: number
        }[]
      }
      withdraw_group_application: {
        Args: { p_application_id: number }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          group_id: number
          id: number
          member_id: string
          note: string | null
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "group_applications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      withdraw_task_interest: {
        Args: { p_task_id: number }
        Returns: {
          assignment_mode: string | null
          audience: string | null
          campaign_id: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          deadline: string | null
          description: string | null
          difficulty: number | null
          duplicated_from_task_id: number | null
          group_id: number
          id: number
          kind: string
          link_label: string | null
          link_url: string | null
          links: NonNullable<Json>
          min_level: number
          parent_task_id: number | null
          queue_closed_at: string | null
          queue_opened_at: string | null
          rating: number | null
          returned_to_progress_at: string | null
          review_round: number
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          submitted_at: string | null
          title: string
          type: string | null
          unfulfilled_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      announce_priority: "critical" | "important" | "normal"
      event_type:
        | "sedinta"
        | "activitate"
        | "call"
        | "eveniment"
        | "deadline"
        | "recrutare"
      member_role:
        "recrut" | "voluntar" | "activ" | "vot" | "bce" | "bc" | "moderator"
      member_status: "activ" | "inactiv" | "alumni"
      noti_kind: "announce" | "deadline" | "event" | "task" | "system"
      task_status:
        | "todo"
        | "in_progress"
        | "in_review"
        | "completed"
        | "unfulfilled"
        | "cancelled"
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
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
      announce_priority: ["critical", "important", "normal"],
      event_type: [
        "sedinta",
        "activitate",
        "call",
        "eveniment",
        "deadline",
        "recrutare",
      ],
      member_role: [
        "recrut",
        "voluntar",
        "activ",
        "vot",
        "bce",
        "bc",
        "moderator",
      ],
      member_status: ["activ", "inactiv", "alumni"],
      noti_kind: ["announce", "deadline", "event", "task", "system"],
      task_status: [
        "todo",
        "in_progress",
        "in_review",
        "completed",
        "unfulfilled",
        "cancelled",
      ],
    },
  },
} as const
