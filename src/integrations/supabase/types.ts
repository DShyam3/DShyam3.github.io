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
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_users: {
        Row: {
          created_at: string
          email: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          note?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ai_arena_scores: {
        Row: {
          arena: string
          license: string | null
          model_name: string
          organization: string | null
          published_on: string | null
          rank: number | null
          rating: number
          rating_lower: number | null
          rating_upper: number | null
          updated_at: string
          votes: number | null
        }
        ComputedFields: never
        Insert: {
          arena: string
          license?: string | null
          model_name: string
          organization?: string | null
          published_on?: string | null
          rank?: number | null
          rating: number
          rating_lower?: number | null
          rating_upper?: number | null
          updated_at?: string
          votes?: number | null
        }
        Update: {
          arena?: string
          license?: string | null
          model_name?: string
          organization?: string | null
          published_on?: string | null
          rank?: number | null
          rating?: number
          rating_lower?: number | null
          rating_upper?: number | null
          updated_at?: string
          votes?: number | null
        }
        Relationships: []
      }
      ai_models: {
        Row: {
          author: string
          context_length: number | null
          hf_checked_at: string | null
          hugging_face_id: string | null
          id: string
          input_usd_per_mtok: number | null
          is_open_weight: boolean
          license: string | null
          listed_at: string | null
          mixture_of_experts: boolean | null
          name: string
          output_usd_per_mtok: number | null
          parameters_b: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author: string
          context_length?: number | null
          hf_checked_at?: string | null
          hugging_face_id?: string | null
          id: string
          input_usd_per_mtok?: number | null
          is_open_weight?: boolean
          license?: string | null
          listed_at?: string | null
          mixture_of_experts?: boolean | null
          name: string
          output_usd_per_mtok?: number | null
          parameters_b?: number | null
          updated_at?: string
        }
        Update: {
          author?: string
          context_length?: number | null
          hf_checked_at?: string | null
          hugging_face_id?: string | null
          id?: string
          input_usd_per_mtok?: number | null
          is_open_weight?: boolean
          license?: string | null
          listed_at?: string | null
          mixture_of_experts?: boolean | null
          name?: string
          output_usd_per_mtok?: number | null
          parameters_b?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      api_usage_daily: {
        Row: {
          day: string
          duration_total_ms: number
          endpoint: string
          id: number
          last_at: string
          outcome: string
          provider: string
          requests: number
          rolled_up_at: string
          source: string
          status_code: number | null
          timed_requests: number
        }
        Insert: {
          day: string
          duration_total_ms?: number
          endpoint: string
          id?: never
          last_at: string
          outcome: string
          provider: string
          requests: number
          rolled_up_at?: string
          source: string
          status_code?: number | null
          timed_requests?: number
        }
        Update: {
          day?: string
          duration_total_ms?: number
          endpoint?: string
          id?: never
          last_at?: string
          outcome?: string
          provider?: string
          requests?: number
          rolled_up_at?: string
          source?: string
          status_code?: number | null
          timed_requests?: number
        }
        Relationships: []
      }
      api_usage_events: {
        Row: {
          duration_ms: number | null
          endpoint: string
          error_message: string | null
          id: number
          occurred_at: string
          outcome: string
          provider: string
          request_count: number
          source: string
          status_code: number | null
          trace_id: string | null
        }
        ComputedFields: never
        Insert: {
          duration_ms?: number | null
          endpoint: string
          error_message?: string | null
          id?: number
          occurred_at?: string
          outcome?: string
          provider: string
          request_count?: number
          source?: string
          status_code?: number | null
          trace_id?: string | null
        }
        Update: {
          duration_ms?: number | null
          endpoint?: string
          error_message?: string | null
          id?: number
          occurred_at?: string
          outcome?: string
          provider?: string
          request_count?: number
          source?: string
          status_code?: number | null
          trace_id?: string | null
        }
        Relationships: []
      }
      articles: {
        Row: {
          author: string | null
          category: string
          created_at: string
          finished_on: string | null
          id: string
          image_url: string | null
          link: string | null
          notes: string | null
          starred: boolean
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          category?: string
          created_at?: string
          finished_on?: string | null
          id?: string
          image_url?: string | null
          link?: string | null
          notes?: string | null
          starred?: boolean
          status?: string
          title: string
        }
        Update: {
          author?: string | null
          category?: string
          created_at?: string
          finished_on?: string | null
          id?: string
          image_url?: string | null
          link?: string | null
          notes?: string | null
          starred?: boolean
          status?: string
          title?: string
        }
        Relationships: []
      }
      belief_revisions: {
        Row: {
          author: string | null
          belief_id: string
          certainty: string | null
          change_note: string | null
          id: string
          quote: string
          replaced_at: string
          retired_at: string | null
          why: string | null
          worded_at: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          belief_id: string
          certainty?: string | null
          change_note?: string | null
          id?: string
          quote: string
          replaced_at?: string
          retired_at?: string | null
          why?: string | null
          worded_at?: string | null
        }
        Update: {
          author?: string | null
          belief_id?: string
          certainty?: string | null
          change_note?: string | null
          id?: string
          quote?: string
          replaced_at?: string
          retired_at?: string | null
          why?: string | null
          worded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "belief_revisions_belief_id_fkey"
            columns: ["belief_id"]
            isOneToOne: false
            referencedRelation: "beliefs"
            referencedColumns: ["id"]
          },
        ]
      }
      beliefs: {
        Row: {
          author: string | null
          certainty: string | null
          change_note: string | null
          created_at: string
          id: string
          is_public: boolean
          quote: string
          retired_at: string | null
          reviewed_at: string | null
          why: string | null
          worded_at: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          certainty?: string | null
          change_note?: string | null
          created_at?: string
          id?: string
          is_public?: boolean
          quote: string
          retired_at?: string | null
          reviewed_at?: string | null
          why?: string | null
          worded_at?: string | null
        }
        Update: {
          author?: string | null
          certainty?: string | null
          change_note?: string | null
          created_at?: string
          id?: string
          is_public?: boolean
          quote?: string
          retired_at?: string | null
          reviewed_at?: string | null
          why?: string | null
          worded_at?: string | null
        }
        Relationships: []
      }
      books: {
        Row: {
          author: string
          category: string
          cover_path: string | null
          cover_url: string | null
          created_at: string
          current_page: number | null
          description: string | null
          finished_on: string | null
          genre: string | null
          id: string
          isbn: string | null
          link: string | null
          page_count: number | null
          price: number | null
          rating: number | null
          started_on: string | null
          tags: string[] | null
          takeaway: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          author: string
          category?: string
          cover_path?: string | null
          cover_url?: string | null
          created_at?: string
          current_page?: number | null
          description?: string | null
          finished_on?: string | null
          genre?: string | null
          id?: string
          isbn?: string | null
          link?: string | null
          page_count?: number | null
          price?: number | null
          rating?: number | null
          started_on?: string | null
          tags?: string[] | null
          takeaway?: string | null
          title: string
        }
        Update: {
          author?: string
          category?: string
          cover_path?: string | null
          cover_url?: string | null
          created_at?: string
          current_page?: number | null
          description?: string | null
          finished_on?: string | null
          genre?: string | null
          id?: string
          isbn?: string | null
          link?: string | null
          page_count?: number | null
          price?: number | null
          rating?: number | null
          started_on?: string | null
          tags?: string[] | null
          takeaway?: string | null
          title?: string
        }
        Relationships: []
      }
      episode_rating_history: {
        Row: {
          changed_at: string
          episode_id: number
          id: number
          new_imdb_id: string | null
          new_rating: number | null
          old_imdb_id: string | null
          old_rating: number | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          episode_id: number
          id?: never
          new_imdb_id?: string | null
          new_rating?: number | null
          old_imdb_id?: string | null
          old_rating?: number | null
        }
        Update: {
          changed_at?: string
          episode_id?: number
          id?: never
          new_imdb_id?: string | null
          new_rating?: number | null
          old_imdb_id?: string | null
          old_rating?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "episode_rating_history_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "tv_show_episodes"
            referencedColumns: ["id"]
          },
        ]
      }
      favourites: {
        Row: {
          category: string | null
          created_at: string | null
          genre_ids: number[] | null
          id: number
          media_type: string
          origin_country: string[] | null
          original_language: string | null
          poster: string | null
          title: string
          tmdb_id: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          genre_ids?: number[] | null
          id?: number
          media_type?: string
          origin_country?: string[] | null
          original_language?: string | null
          poster?: string | null
          title: string
          tmdb_id?: number | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          genre_ids?: number[] | null
          id?: number
          media_type?: string
          origin_country?: string[] | null
          original_language?: string | null
          poster?: string | null
          title?: string
          tmdb_id?: number | null
        }
        Relationships: []
      }
      finance_account_balance_snapshots: {
        Row: {
          account_id: string
          account_name: string
          balance: number
          captured_on: string
          created_at: string
          id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          account_name: string
          balance?: number
          captured_on: string
          created_at?: string
          id?: string
          profile_id: string
        }
        Update: {
          account_id?: string
          account_name?: string
          balance?: number
          captured_on?: string
          created_at?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_account_balance_snapshots_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_bank_accounts: {
        Row: {
          account_number_last4: string | null
          annual_fee: number
          balance: number
          balance_typed: number | null
          balance_typed_on: string | null
          closed_on: string | null
          color: string | null
          created_at: string
          credit_limit: number | null
          emoji: string | null
          id: string
          interest_rate: number | null
          is_default: boolean
          issuer: string | null
          monthly_fee: number | null
          monthly_pay_in_target: number | null
          name: string
          opened_on: string | null
          pending_balance: number | null
          profile_id: string | null
          sort_code: string | null
          statement_balance: number | null
          statement_date: string | null
          statement_due_date: string | null
          type: string
          updated_at: string
          use_case: string | null
        }
        ComputedFields: never
        Insert: {
          account_number_last4?: string | null
          annual_fee?: number
          balance?: number
          balance_typed?: number | null
          balance_typed_on?: string | null
          closed_on?: string | null
          color?: string | null
          created_at?: string
          credit_limit?: number | null
          emoji?: string | null
          id: string
          interest_rate?: number | null
          is_default?: boolean
          issuer?: string | null
          monthly_fee?: number | null
          monthly_pay_in_target?: number | null
          name: string
          opened_on?: string | null
          pending_balance?: number | null
          profile_id?: string | null
          sort_code?: string | null
          statement_balance?: number | null
          statement_date?: string | null
          statement_due_date?: string | null
          type: string
          updated_at?: string
          use_case?: string | null
        }
        Update: {
          account_number_last4?: string | null
          annual_fee?: number
          balance?: number
          balance_typed?: number | null
          balance_typed_on?: string | null
          closed_on?: string | null
          color?: string | null
          created_at?: string
          credit_limit?: number | null
          emoji?: string | null
          id?: string
          interest_rate?: number | null
          is_default?: boolean
          issuer?: string | null
          monthly_fee?: number | null
          monthly_pay_in_target?: number | null
          name?: string
          opened_on?: string | null
          pending_balance?: number | null
          profile_id?: string | null
          sort_code?: string | null
          statement_balance?: number | null
          statement_date?: string | null
          statement_due_date?: string | null
          type?: string
          updated_at?: string
          use_case?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_bank_accounts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_budget_categories: {
        Row: {
          budget_history: Json
          budgeted: number
          created_at: string
          emoji: string | null
          group_type: string | null
          id: string
          is_default: boolean
          is_template: boolean
          name: string
          profile_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget_history?: Json
          budgeted?: number
          created_at?: string
          emoji?: string | null
          group_type?: string | null
          id: string
          is_default?: boolean
          is_template?: boolean
          name: string
          profile_id?: string | null
          updated_at?: string
        }
        Update: {
          budget_history?: Json
          budgeted?: number
          created_at?: string
          emoji?: string | null
          group_type?: string | null
          id?: string
          is_default?: boolean
          is_template?: boolean
          name?: string
          profile_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_budget_categories_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_budget_items: {
        Row: {
          budgeted: number
          category_id: string
          created_at: string
          emoji: string | null
          every_weeks: number | null
          id: string
          is_default: boolean
          is_template: boolean
          linked_account_id: string | null
          name: string
          profile_id: string | null
          provider: string | null
          spent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budgeted?: number
          category_id: string
          created_at?: string
          emoji?: string | null
          every_weeks?: number | null
          id: string
          is_default?: boolean
          is_template?: boolean
          linked_account_id?: string | null
          name: string
          profile_id?: string | null
          provider?: string | null
          spent?: number
          updated_at?: string
        }
        Update: {
          budgeted?: number
          category_id?: string
          created_at?: string
          emoji?: string | null
          every_weeks?: number | null
          id?: string
          is_default?: boolean
          is_template?: boolean
          linked_account_id?: string | null
          name?: string
          profile_id?: string | null
          provider?: string | null
          spent?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_budget_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "finance_budget_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_budget_items_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_budget_presets: {
        Row: {
          created_at: string
          emoji: string | null
          group_type: string | null
          id: string
          is_default: boolean
          name: string
          preset_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji?: string | null
          group_type?: string | null
          id?: string
          is_default?: boolean
          name: string
          preset_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          emoji?: string | null
          group_type?: string | null
          id?: string
          is_default?: boolean
          name?: string
          preset_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      finance_category_rules: {
        Row: {
          account_id: string | null
          category: string
          created_at: string
          direction: string | null
          id: string
          max_amount: number | null
          merchant_pattern: string
          min_amount: number | null
          profile_id: string
          rename_to: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          category: string
          created_at?: string
          direction?: string | null
          id?: string
          max_amount?: number | null
          merchant_pattern: string
          min_amount?: number | null
          profile_id: string
          rename_to?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          category?: string
          created_at?: string
          direction?: string | null
          id?: string
          max_amount?: number | null
          merchant_pattern?: string
          min_amount?: number | null
          profile_id?: string
          rename_to?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_category_rules_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_credit_bureaus: {
        Row: {
          color: string | null
          created_at: string
          emoji: string | null
          gradient: string | null
          id: string
          is_default: boolean
          key: string
          label: string
          max_score: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          emoji?: string | null
          gradient?: string | null
          id?: string
          is_default?: boolean
          key: string
          label: string
          max_score: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          emoji?: string | null
          gradient?: string | null
          id?: string
          is_default?: boolean
          key?: string
          label?: string
          max_score?: number
          updated_at?: string
        }
        Relationships: []
      }
      finance_credit_scores: {
        Row: {
          bureau: string
          created_at: string
          date: string
          id: string
          is_default: boolean
          profile_id: string | null
          score: number
          storage_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bureau: string
          created_at?: string
          date: string
          id: string
          is_default?: boolean
          profile_id?: string | null
          score: number
          storage_path?: string | null
          updated_at?: string
        }
        Update: {
          bureau?: string
          created_at?: string
          date?: string
          id?: string
          is_default?: boolean
          profile_id?: string | null
          score?: number
          storage_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_credit_scores_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_debt_observations: {
        Row: {
          balance: number
          created_at: string
          debt_id: string
          id: string
          note: string | null
          observed_on: string
          profile_id: string
          source: string
          statement_date: string | null
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          debt_id: string
          id: string
          note?: string | null
          observed_on: string
          profile_id: string
          source?: string
          statement_date?: string | null
        }
        Update: {
          balance?: number
          created_at?: string
          debt_id?: string
          id?: string
          note?: string | null
          observed_on?: string
          profile_id?: string
          source?: string
          statement_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_debt_observations_profile_debt_fkey"
            columns: ["profile_id", "debt_id"]
            isOneToOne: false
            referencedRelation: "finance_debts"
            referencedColumns: ["profile_id", "id"]
          },
          {
            foreignKeyName: "finance_debt_observations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_debts: {
        Row: {
          balance: number
          color: string | null
          course_end_date: string | null
          created_at: string
          draws: NonNullable<Json>
          emoji: string | null
          final_payment: number
          id: string
          interest_rate: number
          is_default: boolean
          lender: string | null
          min_payment: number
          name: string
          notes: string | null
          original_amount: number
          payoff_date: string | null
          profile_id: string | null
          rate_periods: NonNullable<Json>
          repayment_type: string
          start_date: string | null
          student_loan_plan: string | null
          type: string
          updated_at: string
          write_off_years: number | null
        }
        ComputedFields: never
        Insert: {
          balance?: number
          color?: string | null
          course_end_date?: string | null
          created_at?: string
          draws?: NonNullable<Json>
          emoji?: string | null
          final_payment?: number
          id: string
          interest_rate?: number
          is_default?: boolean
          lender?: string | null
          min_payment?: number
          name: string
          notes?: string | null
          original_amount?: number
          payoff_date?: string | null
          profile_id?: string | null
          rate_periods?: NonNullable<Json>
          repayment_type?: string
          start_date?: string | null
          student_loan_plan?: string | null
          type: string
          updated_at?: string
          write_off_years?: number | null
        }
        Update: {
          balance?: number
          color?: string | null
          course_end_date?: string | null
          created_at?: string
          draws?: NonNullable<Json>
          emoji?: string | null
          final_payment?: number
          id?: string
          interest_rate?: number
          is_default?: boolean
          lender?: string | null
          min_payment?: number
          name?: string
          notes?: string | null
          original_amount?: number
          payoff_date?: string | null
          profile_id?: string | null
          rate_periods?: NonNullable<Json>
          repayment_type?: string
          start_date?: string | null
          student_loan_plan?: string | null
          type?: string
          updated_at?: string
          write_off_years?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_debts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_deleted_bank_payments: {
        Row: {
          account_id: string | null
          deleted_at: string
          profile_id: string
          provider_transaction_id: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          deleted_at?: string
          profile_id: string
          provider_transaction_id: string
          transaction_id: string
        }
        Update: {
          account_id?: string | null
          deleted_at?: string
          profile_id?: string
          provider_transaction_id?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_deleted_bank_payments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_goal_contributions: {
        Row: {
          amount: number
          bank_account_id: string | null
          created_at: string
          date: string
          goal_id: string
          id: string
          is_default: boolean
          note: string | null
          profile_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          bank_account_id?: string | null
          created_at?: string
          date: string
          goal_id: string
          id: string
          is_default?: boolean
          note?: string | null
          profile_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          bank_account_id?: string | null
          created_at?: string
          date?: string
          goal_id?: string
          id?: string
          is_default?: boolean
          note?: string | null
          profile_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_goal_contributions_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "finance_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_goal_contributions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_goals: {
        Row: {
          created_at: string
          current_amount: number
          emoji: string | null
          id: string
          is_default: boolean
          is_emergency_fund: boolean
          monthly_contribution: number
          name: string
          profile_id: string | null
          start_date: string | null
          status: string
          target_amount: number
          target_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_amount?: number
          emoji?: string | null
          id: string
          is_default?: boolean
          is_emergency_fund?: boolean
          monthly_contribution?: number
          name: string
          profile_id?: string | null
          start_date?: string | null
          status?: string
          target_amount?: number
          target_date?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_amount?: number
          emoji?: string | null
          id?: string
          is_default?: boolean
          is_emergency_fund?: boolean
          monthly_contribution?: number
          name?: string
          profile_id?: string | null
          start_date?: string | null
          status?: string
          target_amount?: number
          target_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_goals_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_holiday_defaults: {
        Row: {
          count: number
          created_at: string
          dates: string | null
          id: string
          is_default: boolean
          month_index: number
          occasion: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          created_at?: string
          dates?: string | null
          id?: string
          is_default?: boolean
          month_index: number
          occasion?: string | null
          updated_at?: string
        }
        Update: {
          count?: number
          created_at?: string
          dates?: string | null
          id?: string
          is_default?: boolean
          month_index?: number
          occasion?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      finance_investment_activities: {
        Row: {
          account_id: string
          activity_type: string
          created_at: string
          id: string
          name: string
          occurred_on: string
          profile_id: string
          provider: string
          quantity: number
          source_reference: string
          ticker: string | null
          unit_price_gbp: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          activity_type: string
          created_at?: string
          id: string
          name: string
          occurred_on: string
          profile_id: string
          provider: string
          quantity: number
          source_reference: string
          ticker?: string | null
          unit_price_gbp?: number | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          activity_type?: string
          created_at?: string
          id?: string
          name?: string
          occurred_on?: string
          profile_id?: string
          provider?: string
          quantity?: number
          source_reference?: string
          ticker?: string | null
          unit_price_gbp?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_investment_activities_account_profile_fkey"
            columns: ["account_id", "profile_id"]
            isOneToOne: false
            referencedRelation: "finance_bank_accounts"
            referencedColumns: ["id", "profile_id"]
          },
          {
            foreignKeyName: "finance_investment_activities_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_investment_holdings: {
        Row: {
          account_id: string | null
          avg_price: number
          category: string
          cost_basis_known: boolean
          created_at: string
          current_price: number
          current_price_known: boolean
          id: string
          name: string
          profile_id: string
          shares: number
          ticker: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          avg_price: number
          category: string
          cost_basis_known?: boolean
          created_at?: string
          current_price: number
          current_price_known?: boolean
          id: string
          name: string
          profile_id: string
          shares: number
          ticker?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          avg_price?: number
          category?: string
          cost_basis_known?: boolean
          created_at?: string
          current_price?: number
          current_price_known?: boolean
          id?: string
          name?: string
          profile_id?: string
          shares?: number
          ticker?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_investment_holdings_account_profile_fkey"
            columns: ["account_id", "profile_id"]
            isOneToOne: false
            referencedRelation: "finance_bank_accounts"
            referencedColumns: ["id", "profile_id"]
          },
          {
            foreignKeyName: "finance_investment_holdings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_memberships: {
        Row: {
          annual_fee: number
          created_at: string
          id: string
          is_default: boolean
          name: string
          profile_id: string | null
          renews_on: string | null
          status: string | null
          type: string
          updated_at: string
          use_case: string | null
        }
        ComputedFields: never
        Insert: {
          annual_fee?: number
          created_at?: string
          id: string
          is_default?: boolean
          name: string
          profile_id?: string | null
          renews_on?: string | null
          status?: string | null
          type: string
          updated_at?: string
          use_case?: string | null
        }
        Update: {
          annual_fee?: number
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          profile_id?: string | null
          renews_on?: string | null
          status?: string | null
          type?: string
          updated_at?: string
          use_case?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_memberships_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_merchant_logos: {
        Row: {
          resolved_at: string
          slug: string
          source_domain: string | null
          storage_path: string | null
        }
        ComputedFields: never
        Insert: {
          resolved_at?: string
          slug: string
          source_domain?: string | null
          storage_path?: string | null
        }
        Update: {
          resolved_at?: string
          slug?: string
          source_domain?: string | null
          storage_path?: string | null
        }
        Relationships: []
      }
      finance_net_worth_snapshots: {
        Row: {
          assets: number
          captured_on: string
          created_at: string
          id: string
          liabilities: number
          net_worth: number
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          assets?: number
          captured_on: string
          created_at?: string
          id?: string
          liabilities?: number
          net_worth?: number
          profile_id: string
        }
        Update: {
          assets?: number
          captured_on?: string
          created_at?: string
          id?: string
          liabilities?: number
          net_worth?: number
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_net_worth_snapshots_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_payroll_names: {
        Row: {
          names: string[]
          role_key: string
        }
        ComputedFields: never
        Insert: {
          names: string[]
          role_key: string
        }
        Update: {
          names?: string[]
          role_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_payroll_names_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: true
            referencedRelation: "site_content"
            referencedColumns: ["key"]
          },
        ]
      }
      finance_payslip_reimbursement_links: {
        Row: {
          confirmed_at: string
          id: string
          line_amount: number
          line_index: number
          line_label: string
          payslip_id: string
          profile_id: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          id?: string
          line_amount: number
          line_index: number
          line_label: string
          payslip_id: string
          profile_id: string
          transaction_id: string
        }
        Update: {
          confirmed_at?: string
          id?: string
          line_amount?: number
          line_index?: number
          line_label?: string
          payslip_id?: string
          profile_id?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_payslip_reimbursement_links_payslip_fkey"
            columns: ["profile_id", "payslip_id"]
            isOneToOne: false
            referencedRelation: "finance_payslips"
            referencedColumns: ["profile_id", "id"]
          },
          {
            foreignKeyName: "finance_payslip_reimbursement_links_profile_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payslip_reimbursement_links_transaction_fkey"
            columns: ["profile_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
        ]
      }
      finance_dismissed_suggestions: {
        Row: {
          dismissed_at: string
          fingerprint: string
          id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string
          fingerprint: string
          id: string
          profile_id: string
        }
        Update: {
          dismissed_at?: string
          fingerprint?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_dismissed_suggestions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_transaction_netting: {
        Row: {
          created_at: string
          id: string
          inflow_transaction_id: string
          kind: string
          parent_transaction_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          inflow_transaction_id: string
          kind: string
          parent_transaction_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          id?: string
          inflow_transaction_id?: string
          kind?: string
          parent_transaction_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transaction_netting_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_transaction_netting_profile_parent_fkey"
            columns: ["profile_id", "parent_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
          {
            foreignKeyName: "finance_transaction_netting_profile_inflow_fkey"
            columns: ["profile_id", "inflow_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
        ]
      }
      finance_transaction_splits: {
        Row: {
          amount: number
          category: string
          created_at: string
          id: string
          position: number
          profile_id: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          created_at?: string
          id?: string
          position: number
          profile_id: string
          transaction_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          id?: string
          position?: number
          profile_id?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transaction_splits_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_transaction_splits_profile_transaction_fkey"
            columns: ["profile_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
        ]
      }
      finance_payslip_transaction_reconciliations: {
        Row: {
          confirmed_at: string
          created_at: string
          id: string
          payslip_id: string
          profile_id: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          created_at?: string
          id?: string
          payslip_id: string
          profile_id: string
          transaction_id: string
        }
        Update: {
          confirmed_at?: string
          created_at?: string
          id?: string
          payslip_id?: string
          profile_id?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_payslip_transaction_reconciliations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payslip_transaction_reconciliations_profile_payslip_fke"
            columns: ["profile_id", "payslip_id"]
            isOneToOne: false
            referencedRelation: "finance_payslips"
            referencedColumns: ["profile_id", "id"]
          },
          {
            foreignKeyName: "finance_payslip_transaction_reconciliations_profile_transaction"
            columns: ["profile_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
        ]
      }
      finance_payslips: {
        Row: {
          created_at: string
          employer: string
          gross: number
          id: string
          income_tax: number
          lines: NonNullable<Json>
          national_insurance: number
          net: number
          notes: string | null
          other_deductions: number
          pay_date: string
          pension_employee: number
          pension_employer: number
          period_end: string | null
          period_start: string | null
          profile_id: string
          storage_path: string | null
          student_loan: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employer?: string
          gross?: number
          id: string
          income_tax?: number
          lines?: NonNullable<Json>
          national_insurance?: number
          net?: number
          notes?: string | null
          other_deductions?: number
          pay_date: string
          pension_employee?: number
          pension_employer?: number
          period_end?: string | null
          period_start?: string | null
          profile_id: string
          storage_path?: string | null
          student_loan?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          employer?: string
          gross?: number
          id?: string
          income_tax?: number
          lines?: NonNullable<Json>
          national_insurance?: number
          net?: number
          notes?: string | null
          other_deductions?: number
          pay_date?: string
          pension_employee?: number
          pension_employer?: number
          period_end?: string | null
          period_start?: string | null
          profile_id?: string
          storage_path?: string | null
          student_loan?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_payslips_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_profile_transfers: {
        Row: {
          amount: number
          created_at: string
          date: string
          from_profile_id: string
          from_transaction_id: string | null
          id: string
          note: string | null
          to_profile_id: string
          to_transaction_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          date: string
          from_profile_id: string
          from_transaction_id?: string | null
          id?: string
          note?: string | null
          to_profile_id: string
          to_transaction_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          from_profile_id?: string
          from_transaction_id?: string | null
          id?: string
          note?: string | null
          to_profile_id?: string
          to_transaction_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_profile_transfers_from_profile_id_fkey"
            columns: ["from_profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_profile_transfers_from_transaction_id_fkey"
            columns: ["from_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_profile_transfers_to_profile_id_fkey"
            columns: ["to_profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_profile_transfers_to_transaction_id_fkey"
            columns: ["to_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_profiles: {
        Row: {
          birth_year: number | null
          created_at: string
          currency: string
          emoji: string | null
          id: string
          is_public: boolean
          is_self: boolean
          name: string
          owner_user_id: string | null
          pension_growth_percent: number
          region: string
          retirement_age: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birth_year?: number | null
          created_at?: string
          currency?: string
          emoji?: string | null
          id?: string
          is_public?: boolean
          is_self?: boolean
          name: string
          owner_user_id?: string | null
          pension_growth_percent?: number
          region?: string
          retirement_age?: number
          updated_at?: string
        }
        Update: {
          birth_year?: number | null
          created_at?: string
          currency?: string
          emoji?: string | null
          id?: string
          is_public?: boolean
          is_self?: boolean
          name?: string
          owner_user_id?: string | null
          pension_growth_percent?: number
          region?: string
          retirement_age?: number
          updated_at?: string
        }
        Relationships: []
      }
      finance_recurring_bills: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          detection_key: string | null
          due_date: number
          due_month: number | null
          emoji: string | null
          frequency: string
          id: string
          is_default: boolean
          is_paid: boolean
          last_paid_date: string | null
          linked_account_id: string | null
          linked_budget_item_id: string | null
          name: string
          paid_for_due_date: string | null
          pays_account_id: string | null
          plan: Json | null
          profile_id: string | null
          provider: string | null
          status: string
          tag: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category?: string | null
          created_at?: string
          detection_key?: string | null
          due_date: number
          due_month?: number | null
          emoji?: string | null
          frequency?: string
          id: string
          is_default?: boolean
          is_paid?: boolean
          last_paid_date?: string | null
          linked_account_id?: string | null
          linked_budget_item_id?: string | null
          name: string
          paid_for_due_date?: string | null
          pays_account_id?: string | null
          plan?: Json | null
          profile_id?: string | null
          provider?: string | null
          status?: string
          tag?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          detection_key?: string | null
          due_date?: number
          due_month?: number | null
          emoji?: string | null
          frequency?: string
          id?: string
          is_default?: boolean
          is_paid?: boolean
          last_paid_date?: string | null
          linked_account_id?: string | null
          linked_budget_item_id?: string | null
          name?: string
          paid_for_due_date?: string | null
          pays_account_id?: string | null
          plan?: Json | null
          profile_id?: string | null
          provider?: string | null
          status?: string
          tag?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_recurring_bills_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_recurring_templates: {
        Row: {
          budget_category_name: string | null
          category: string
          created_at: string
          default_amount: number
          emoji: string | null
          frequency: string
          id: string
          is_default: boolean
          linked_budget_item_id: string | null
          name: string
          tag: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget_category_name?: string | null
          category: string
          created_at?: string
          default_amount?: number
          emoji?: string | null
          frequency?: string
          id?: string
          is_default?: boolean
          linked_budget_item_id?: string | null
          name: string
          tag?: string | null
          updated_at?: string
        }
        Update: {
          budget_category_name?: string | null
          category?: string
          created_at?: string
          default_amount?: number
          emoji?: string | null
          frequency?: string
          id?: string
          is_default?: boolean
          linked_budget_item_id?: string | null
          name?: string
          tag?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      finance_settings: {
        Row: {
          bank_holidays: number
          birthday_day: number | null
          birthday_leave_enabled: boolean
          birthday_leave_rule: string
          birthday_month: number | null
          employer_pension_percent: number
          gross_salary: number
          id: string
          is_default: boolean
          isa_paid_in: number | null
          isa_paid_in_on: string | null
          leave_policy: NonNullable<Json>
          package_benefits: NonNullable<Json>
          pay_day_of_month: number | null
          payday_biweekly_anchor: string | null
          payday_schedule: string | null
          payday_weekday: number | null
          pension_type: string
          pension_type_before: string | null
          pension_type_since: string | null
          personal_allowance: number
          personal_pension_percent: number
          profile_id: string | null
          student_loan_plan: string
          tax_code: string
          uk_region: string
          updated_at: string
          weekends: number
          work_holidays: number
          working_hours_per_day: number
        }
        ComputedFields: never
        Insert: {
          bank_holidays?: number
          birthday_day?: number | null
          birthday_leave_enabled?: boolean
          birthday_leave_rule?: string
          birthday_month?: number | null
          employer_pension_percent?: number
          gross_salary?: number
          id?: string
          is_default?: boolean
          isa_paid_in?: number | null
          isa_paid_in_on?: string | null
          leave_policy?: NonNullable<Json>
          package_benefits?: NonNullable<Json>
          pay_day_of_month?: number | null
          payday_biweekly_anchor?: string | null
          payday_schedule?: string | null
          payday_weekday?: number | null
          pension_type?: string
          pension_type_before?: string | null
          pension_type_since?: string | null
          personal_allowance?: number
          personal_pension_percent?: number
          profile_id?: string | null
          student_loan_plan?: string
          tax_code?: string
          uk_region?: string
          updated_at?: string
          weekends?: number
          work_holidays?: number
          working_hours_per_day?: number
        }
        Update: {
          bank_holidays?: number
          birthday_day?: number | null
          birthday_leave_enabled?: boolean
          birthday_leave_rule?: string
          birthday_month?: number | null
          employer_pension_percent?: number
          gross_salary?: number
          id?: string
          is_default?: boolean
          isa_paid_in?: number | null
          isa_paid_in_on?: string | null
          leave_policy?: NonNullable<Json>
          package_benefits?: NonNullable<Json>
          pay_day_of_month?: number | null
          payday_biweekly_anchor?: string | null
          payday_schedule?: string | null
          payday_weekday?: number | null
          pension_type?: string
          pension_type_before?: string | null
          pension_type_since?: string | null
          personal_allowance?: number
          personal_pension_percent?: number
          profile_id?: string | null
          student_loan_plan?: string
          tax_code?: string
          uk_region?: string
          updated_at?: string
          weekends?: number
          work_holidays?: number
          working_hours_per_day?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_settings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_student_loan_rates: {
        Row: {
          bank_rate_percent: number | null
          cap_percent: number | null
          created_at: string
          effective_from: string
          id: string
          is_default: boolean
          plan2_lower_threshold: number | null
          plan2_upper_threshold: number | null
          rpi_percent: number
          source: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_rate_percent?: number | null
          cap_percent?: number | null
          created_at?: string
          effective_from: string
          id?: string
          is_default?: boolean
          plan2_lower_threshold?: number | null
          plan2_upper_threshold?: number | null
          rpi_percent: number
          source?: string | null
          updated_at?: string
        }
        Update: {
          bank_rate_percent?: number | null
          cap_percent?: number | null
          created_at?: string
          effective_from?: string
          id?: string
          is_default?: boolean
          plan2_lower_threshold?: number | null
          plan2_upper_threshold?: number | null
          rpi_percent?: number
          source?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      finance_sync_log: {
        Row: {
          accounts_synced: number
          banks: NonNullable<Json>
          connections_synced: number
          duration_ms: number
          error_message: string | null
          id: string
          profile_id: string
          status: string
          synced_at: string
          transactions_new: number
          transactions_synced: number
          trigger: string
        }
        ComputedFields: never
        Insert: {
          accounts_synced?: number
          banks?: NonNullable<Json>
          connections_synced?: number
          duration_ms?: number
          error_message?: string | null
          id?: string
          profile_id: string
          status: string
          synced_at?: string
          transactions_new?: number
          transactions_synced?: number
          trigger: string
        }
        Update: {
          accounts_synced?: number
          banks?: NonNullable<Json>
          connections_synced?: number
          duration_ms?: number
          error_message?: string | null
          id?: string
          profile_id?: string
          status?: string
          synced_at?: string
          transactions_new?: number
          transactions_synced?: number
          trigger?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_sync_log_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_transactions: {
        Row: {
          account_id: string | null
          amount: number
          bank_account_id: string | null
          category: string | null
          created_at: string
          date: string
          goal_id: string | null
          id: string
          is_default: boolean
          is_recurring: boolean | null
          is_reviewed: boolean
          merchant: string | null
          name: string
          notes: string | null
          profile_id: string | null
          provider_category: string | null
          provider_transaction_id: string | null
          tags: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount?: number
          bank_account_id?: string | null
          category?: string | null
          created_at?: string
          date: string
          goal_id?: string | null
          id: string
          is_default?: boolean
          is_recurring?: boolean | null
          is_reviewed?: boolean
          merchant?: string | null
          name: string
          notes?: string | null
          profile_id?: string | null
          provider_category?: string | null
          provider_transaction_id?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          bank_account_id?: string | null
          category?: string | null
          created_at?: string
          date?: string
          goal_id?: string | null
          id?: string
          is_default?: boolean
          is_recurring?: boolean | null
          is_reviewed?: boolean
          merchant?: string | null
          name?: string
          notes?: string | null
          profile_id?: string | null
          provider_category?: string | null
          provider_transaction_id?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "finance_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_transactions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_transfer_dismissals: {
        Row: {
          created_at: string
          dismissed_at: string
          id: string
          inflow_transaction_id: string
          outflow_transaction_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dismissed_at?: string
          id: string
          inflow_transaction_id: string
          outflow_transaction_id: string
          profile_id: string
        }
        Update: {
          created_at?: string
          dismissed_at?: string
          id?: string
          inflow_transaction_id?: string
          outflow_transaction_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transfer_dismissals_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_transfer_dismissals_profile_inflow_fkey"
            columns: ["profile_id", "inflow_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
          {
            foreignKeyName: "finance_transfer_dismissals_profile_outflow_fkey"
            columns: ["profile_id", "outflow_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
        ]
      }
      finance_transfer_links: {
        Row: {
          confirmed_at: string
          created_at: string
          id: string
          inflow_transaction_id: string
          outflow_transaction_id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          created_at?: string
          id: string
          inflow_transaction_id: string
          outflow_transaction_id: string
          profile_id: string
        }
        Update: {
          confirmed_at?: string
          created_at?: string
          id?: string
          inflow_transaction_id?: string
          outflow_transaction_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transfer_links_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_transfer_links_profile_inflow_fkey"
            columns: ["profile_id", "inflow_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
          {
            foreignKeyName: "finance_transfer_links_profile_outflow_fkey"
            columns: ["profile_id", "outflow_transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
        ]
      }
      finance_transfer_single_legs: {
        Row: {
          created_at: string
          decided_at: string
          id: string
          profile_id: string
          transaction_id: string
          verdict: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string
          id: string
          profile_id: string
          transaction_id: string
          verdict: string
        }
        Update: {
          created_at?: string
          decided_at?: string
          id?: string
          profile_id?: string
          transaction_id?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transfer_single_legs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_transfer_single_legs_profile_transaction_fkey"
            columns: ["profile_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["profile_id", "id"]
          },
        ]
      }
      finance_truelayer_connection: {
        Row: {
          access_token: string | null
          backfill_complete: boolean
          backfilled_from: string | null
          consent_expires_at: string | null
          created_at: string
          expires_at: string | null
          id: string
          last_synced_at: string | null
          profile_id: string
          provider_id: string
          provider_logo_uri: string | null
          provider_name: string
          refresh_token: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          backfill_complete?: boolean
          backfilled_from?: string | null
          consent_expires_at?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          last_synced_at?: string | null
          profile_id: string
          provider_id: string
          provider_logo_uri?: string | null
          provider_name?: string
          refresh_token?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          backfill_complete?: boolean
          backfilled_from?: string | null
          consent_expires_at?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          last_synced_at?: string | null
          profile_id?: string
          provider_id?: string
          provider_logo_uri?: string | null
          provider_name?: string
          refresh_token?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_truelayer_connection_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_truelayer_oauth_states: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          profile_id: string
          redirect_uri: string
          state_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          profile_id: string
          redirect_uri: string
          state_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          profile_id?: string
          redirect_uri?: string
          state_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_truelayer_oauth_states_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_truelayer_source_sync: {
        Row: {
          backfill_complete: boolean
          backfilled_from: string | null
          connection_id: string
          created_at: string
          id: string
          last_synced_at: string | null
          provider_account_id: string
          source_kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          backfill_complete?: boolean
          backfilled_from?: string | null
          connection_id: string
          created_at?: string
          id?: string
          last_synced_at?: string | null
          provider_account_id: string
          source_kind: string
          updated_at?: string
        }
        Update: {
          backfill_complete?: boolean
          backfilled_from?: string | null
          connection_id?: string
          created_at?: string
          id?: string
          last_synced_at?: string | null
          provider_account_id?: string
          source_kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_truelayer_source_sync_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "finance_truelayer_connection"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_user_holidays: {
        Row: {
          count: number
          created_at: string
          end_date: string
          half_day: string | null
          id: string
          is_default: boolean
          occasion: string | null
          profile_id: string | null
          start_date: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          created_at?: string
          end_date: string
          half_day?: string | null
          id: string
          is_default?: boolean
          occasion?: string | null
          profile_id?: string | null
          start_date: string
          type?: string
          updated_at?: string
        }
        Update: {
          count?: number
          created_at?: string
          end_date?: string
          half_day?: string | null
          id?: string
          is_default?: boolean
          occasion?: string | null
          profile_id?: string | null
          start_date?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_user_holidays_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "finance_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      image_cache: {
        Row: {
          backdrop: string | null
          failure: string | null
          height: number | null
          keep_background: boolean
          processed_at: string
          source_hash: string
          source_url: string
          storage_path: string | null
          tone: string | null
          transparent: boolean
          width: number | null
        }
        ComputedFields: never
        Insert: {
          backdrop?: string | null
          failure?: string | null
          height?: number | null
          keep_background?: boolean
          processed_at?: string
          source_hash: string
          source_url: string
          storage_path?: string | null
          tone?: string | null
          transparent?: boolean
          width?: number | null
        }
        Update: {
          backdrop?: string | null
          failure?: string | null
          height?: number | null
          keep_background?: boolean
          processed_at?: string
          source_hash?: string
          source_url?: string
          storage_path?: string | null
          tone?: string | null
          transparent?: boolean
          width?: number | null
        }
        Relationships: []
      }
      inspirations: {
        Row: {
          category: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          link: string | null
          name: string
          why_i_like: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          link?: string | null
          name: string
          why_i_like?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          link?: string | null
          name?: string
          why_i_like?: string | null
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          brand: string | null
          category: string
          created_at: string
          description: string | null
          edc_order: number | null
          edc_slot: string | null
          gone_on: string | null
          gone_reason: string | null
          id: string
          image: string | null
          is_edc: boolean | null
          is_new: boolean | null
          is_wishlist: boolean | null
          link: string | null
          name: string
          specs: string | null
          subcategory: string | null
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          category?: string
          created_at?: string
          description?: string | null
          edc_order?: number | null
          edc_slot?: string | null
          gone_on?: string | null
          gone_reason?: string | null
          id?: string
          image?: string | null
          is_edc?: boolean | null
          is_new?: boolean | null
          is_wishlist?: boolean | null
          link?: string | null
          name: string
          specs?: string | null
          subcategory?: string | null
        }
        Update: {
          brand?: string | null
          category?: string
          created_at?: string
          description?: string | null
          edc_order?: number | null
          edc_slot?: string | null
          gone_on?: string | null
          gone_reason?: string | null
          id?: string
          image?: string | null
          is_edc?: boolean | null
          is_new?: boolean | null
          is_wishlist?: boolean | null
          link?: string | null
          name?: string
          specs?: string | null
          subcategory?: string | null
        }
        Relationships: []
      }
      inventory_kit_items: {
        Row: {
          created_at: string
          item_id: string
          kit_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          item_id: string
          kit_id: string
        }
        Update: {
          created_at?: string
          item_id?: string
          kit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_kit_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_kit_items_kit_id_fkey"
            columns: ["kit_id"]
            isOneToOne: false
            referencedRelation: "inventory_kits"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_kits: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      inventory_private: {
        Row: {
          bought_from: string | null
          description: string | null
          item_id: string
          notes: string | null
          price: number | null
          purchased_on: string | null
          specs: string | null
          warranty_ends_on: string | null
        }
        ComputedFields: never
        Insert: {
          bought_from?: string | null
          description?: string | null
          item_id: string
          notes?: string | null
          price?: number | null
          purchased_on?: string | null
          specs?: string | null
          warranty_ends_on?: string | null
        }
        Update: {
          bought_from?: string | null
          description?: string | null
          item_id?: string
          notes?: string | null
          price?: number | null
          purchased_on?: string | null
          specs?: string | null
          warranty_ends_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_private_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_uses: {
        Row: {
          created_at: string
          item_id: string
          used_on: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          item_id: string
          used_on: string
        }
        Update: {
          created_at?: string
          item_id?: string
          used_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_uses_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      link_checks: {
        Row: {
          check_error: string | null
          check_failures: number
          check_status: number | null
          checked_at: string
          failing_since: string | null
          link_id: string
          url: string
        }
        ComputedFields: never
        Insert: {
          check_error?: string | null
          check_failures?: number
          check_status?: number | null
          checked_at: string
          failing_since?: string | null
          link_id: string
          url: string
        }
        Update: {
          check_error?: string | null
          check_failures?: number
          check_status?: number | null
          checked_at?: string
          failing_since?: string | null
          link_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "link_checks_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: true
            referencedRelation: "links"
            referencedColumns: ["id"]
          },
        ]
      }
      links: {
        Row: {
          category: string
          created_at: string
          description: string | null
          icon: string | null
          id: string
          name: string
          url: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          url: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          url?: string
        }
        Relationships: []
      }
      movies: {
        Row: {
          announced: boolean
          cinema_facts: Json | null
          rating_edited_at: string | null
          watched_edited_at: string | null
          additional_franchises: string[]
          backdrop: string | null
          collection_id: number | null
          collection_name: string | null
          directors: string[] | null
          franchise: string | null
          genre: string | null
          genre_ids: number[] | null
          id: number
          imdb_id: string | null
          imdb_rating: number | null
          imdb_votes: number | null
          last_activity_at: string | null
          library_state: string
          metacritic_id: string | null
          metascore: number | null
          origin_country: string[] | null
          original_language: string | null
          overview: string | null
          pinned: boolean
          platform: string | null
          platforms: string[] | null
          poster: string | null
          release_date: string | null
          release_year: number | null
          rt_id: string | null
          rt_score: number | null
          runtime: number | null
          scores_checked_at: string | null
          title: string
          tmdb_id: number | null
          tmdb_rating: number | null
          tmdb_votes: number | null
          top_cast: string[] | null
          trailer_key: string | null
          watch_links: NonNullable<Json>
          watched: boolean
          watched_at: string | null
        }
        ComputedFields: never
        Insert: {
          announced?: boolean
          cinema_facts?: Json | null
          rating_edited_at?: string | null
          watched_edited_at?: string | null
          additional_franchises?: string[]
          backdrop?: string | null
          collection_id?: number | null
          collection_name?: string | null
          directors?: string[] | null
          franchise?: string | null
          genre?: string | null
          genre_ids?: number[] | null
          id?: number
          imdb_id?: string | null
          imdb_rating?: number | null
          imdb_votes?: number | null
          last_activity_at?: string | null
          library_state?: string
          metacritic_id?: string | null
          metascore?: number | null
          origin_country?: string[] | null
          original_language?: string | null
          overview?: string | null
          pinned?: boolean
          platform?: string | null
          platforms?: string[] | null
          poster?: string | null
          release_date?: string | null
          release_year?: number | null
          rt_id?: string | null
          rt_score?: number | null
          runtime?: number | null
          scores_checked_at?: string | null
          title: string
          tmdb_id?: number | null
          tmdb_rating?: number | null
          tmdb_votes?: number | null
          top_cast?: string[] | null
          trailer_key?: string | null
          watch_links?: NonNullable<Json>
          watched?: boolean
          watched_at?: string | null
        }
        Update: {
          announced?: boolean
          cinema_facts?: Json | null
          rating_edited_at?: string | null
          watched_edited_at?: string | null
          additional_franchises?: string[]
          backdrop?: string | null
          collection_id?: number | null
          collection_name?: string | null
          directors?: string[] | null
          franchise?: string | null
          genre?: string | null
          genre_ids?: number[] | null
          id?: number
          imdb_id?: string | null
          imdb_rating?: number | null
          imdb_votes?: number | null
          last_activity_at?: string | null
          library_state?: string
          metacritic_id?: string | null
          metascore?: number | null
          origin_country?: string[] | null
          original_language?: string | null
          overview?: string | null
          pinned?: boolean
          platform?: string | null
          platforms?: string[] | null
          poster?: string | null
          release_date?: string | null
          release_year?: number | null
          rt_id?: string | null
          rt_score?: number | null
          runtime?: number | null
          scores_checked_at?: string | null
          title?: string
          tmdb_id?: number | null
          tmdb_rating?: number | null
          tmdb_votes?: number | null
          top_cast?: string[] | null
          trailer_key?: string | null
          watch_links?: NonNullable<Json>
          watched?: boolean
          watched_at?: string | null
        }
        Relationships: []
      }
      news_items: {
        Row: {
          first_seen_at: string
          id: string
          published_at: string | null
          source_id: string
          summary: string | null
          title: string
          url: string
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string
          id?: string
          published_at?: string | null
          source_id: string
          summary?: string | null
          title: string
          url: string
        }
        Update: {
          first_seen_at?: string
          id?: string
          published_at?: string | null
          source_id?: string
          summary?: string | null
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "news_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      news_sources: {
        Row: {
          created_at: string
          enabled: boolean
          feed_url: string
          id: string
          name: string
          site_url: string | null
          topic: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          feed_url: string
          id: string
          name: string
          site_url?: string | null
          topic?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          feed_url?: string
          id?: string
          name?: string
          site_url?: string | null
          topic?: string
        }
        Relationships: []
      }
      news_sync_status: {
        Row: {
          source: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          source: string
          synced_at: string
        }
        Update: {
          source?: string
          synced_at?: string
        }
        Relationships: []
      }
      photo_camera_details: {
        Row: {
          aperture: number | null
          camera: string | null
          image_url: string
          iso: number | null
          lens: string | null
          shutter_seconds: number | null
          taken_at: string | null
        }
        ComputedFields: never
        Insert: {
          aperture?: number | null
          camera?: string | null
          image_url: string
          iso?: number | null
          lens?: string | null
          shutter_seconds?: number | null
          taken_at?: string | null
        }
        Update: {
          aperture?: number | null
          camera?: string | null
          image_url?: string
          iso?: number | null
          lens?: string | null
          shutter_seconds?: number | null
          taken_at?: string | null
        }
        Relationships: []
      }
      photos: {
        Row: {
          caption: string | null
          created_at: string
          description: string | null
          id: string
          image_url: string
          location: string | null
          photographer: string | null
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url: string
          location?: string | null
          photographer?: string | null
        }
        Update: {
          caption?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string
          location?: string | null
          photographer?: string | null
        }
        Relationships: []
      }
      project_pictures: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          image_url: string
          position: number
          project_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          image_url: string
          position?: number
          project_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          image_url?: string
          position?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_pictures_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          approach: string | null
          created_at: string
          id: string
          image: string | null
          learned: string | null
          made_of: string | null
          problem: string | null
          skills: string | null
          slug: string
          status: string
          summary: string | null
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          approach?: string | null
          created_at?: string
          id?: string
          image?: string | null
          learned?: string | null
          made_of?: string | null
          problem?: string | null
          skills?: string | null
          slug?: string
          status?: string
          summary?: string | null
          title: string
          url?: string | null
        }
        Update: {
          approach?: string | null
          created_at?: string
          id?: string
          image?: string | null
          learned?: string | null
          made_of?: string | null
          problem?: string | null
          skills?: string | null
          slug?: string
          status?: string
          summary?: string | null
          title?: string
          url?: string | null
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          key: string
          window_start: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      recipe_book_entries: {
        Row: {
          created_at: string
          recipe_book_id: string
          recipe_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          recipe_book_id: string
          recipe_id: string
        }
        Update: {
          created_at?: string
          recipe_book_id?: string
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_book_entries_recipe_book_id_fkey"
            columns: ["recipe_book_id"]
            isOneToOne: false
            referencedRelation: "recipe_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_book_entries_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_books: {
        Row: {
          book_id: string | null
          color: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          book_id?: string | null
          color?: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          book_id?: string | null
          color?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_books_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: true
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_cooks: {
        Row: {
          created_at: string
          id: string
          made_on: string
          next_time: string | null
          rating: number | null
          recipe_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          made_on: string
          next_time?: string | null
          rating?: number | null
          recipe_id: string
        }
        Update: {
          created_at?: string
          id?: string
          made_on?: string
          next_time?: string | null
          rating?: number | null
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_cooks_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          category: string
          cook_minutes: number | null
          cooked_on: string[] | null
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          ingredients: string | null
          instructions: string | null
          is_personal: boolean
          link: string | null
          place_country: string | null
          place_name: string | null
          prep_minutes: number | null
          servings: number | null
          style: string | null
          tags: string[] | null
          title: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          cook_minutes?: number | null
          cooked_on?: string[] | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          ingredients?: string | null
          instructions?: string | null
          is_personal?: boolean
          link?: string | null
          place_country?: string | null
          place_name?: string | null
          prep_minutes?: number | null
          servings?: number | null
          style?: string | null
          tags?: string[] | null
          title: string
        }
        Update: {
          category?: string
          cook_minutes?: number | null
          cooked_on?: string[] | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          ingredients?: string | null
          instructions?: string | null
          is_personal?: boolean
          link?: string | null
          place_country?: string | null
          place_name?: string | null
          prep_minutes?: number | null
          servings?: number | null
          style?: string | null
          tags?: string[] | null
          title?: string
        }
        Relationships: []
      }
      site_content: {
        Row: {
          content: string | null
          key: string
          metadata: Json | null
          order: number | null
          section: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          key: string
          metadata?: Json | null
          order?: number | null
          section?: string | null
          updated_at?: string
        }
        Update: {
          content?: string | null
          key?: string
          metadata?: Json | null
          order?: number | null
          section?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sync_log: {
        Row: {
          duration_ms: number | null
          error_message: string | null
          id: number
          items_synced: number | null
          shard: number | null
          shard_count: number | null
          status: string
          sync_type: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          duration_ms?: number | null
          error_message?: string | null
          id?: number
          items_synced?: number | null
          shard?: number | null
          shard_count?: number | null
          status?: string
          sync_type?: string
          synced_at?: string
        }
        Update: {
          duration_ms?: number | null
          error_message?: string | null
          id?: number
          items_synced?: number | null
          shard?: number | null
          shard_count?: number | null
          status?: string
          sync_type?: string
          synced_at?: string
        }
        Relationships: []
      }
      thoughts: {
        Row: {
          body: string | null
          category: string
          created_at: string
          excerpt: string | null
          id: string
          image_url: string | null
          published_on: string | null
          slug: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          category?: string
          created_at?: string
          excerpt?: string | null
          id?: string
          image_url?: string | null
          published_on?: string | null
          slug: string
          title: string
        }
        Update: {
          body?: string | null
          category?: string
          created_at?: string
          excerpt?: string | null
          id?: string
          image_url?: string | null
          published_on?: string | null
          slug?: string
          title?: string
        }
        Relationships: []
      }
      travel_import_declined: {
        Row: {
          declined_at: string
          owner_id: string
          source_key: string
        }
        ComputedFields: never
        Insert: {
          declined_at?: string
          owner_id?: string
          source_key: string
        }
        Update: {
          declined_at?: string
          owner_id?: string
          source_key?: string
        }
        Relationships: []
      }
      travel_itinerary: {
        Row: {
          arrival_time_zone: string | null
          cabin: string | null
          carrier: string | null
          created_at: string
          delay_minutes: number | null
          dest_lat: number | null
          dest_lon: number | null
          destination: string | null
          distance_km: number | null
          duration_minutes: number | null
          end_date: string | null
          end_time: string | null
          id: string
          is_public: boolean
          kind: string
          notes: string
          origin: string | null
          origin_lat: number | null
          origin_lon: number | null
          owner_id: string
          seat: string | null
          service_number: string | null
          source_key: string | null
          source_name: string | null
          start_date: string | null
          start_time: string | null
          status: string
          time_zone: string | null
          title: string
          track_points: Json | null
          trip_id: string | null
          updated_at: string
          vehicle_type: string | null
        }
        ComputedFields: never
        Insert: {
          arrival_time_zone?: string | null
          cabin?: string | null
          carrier?: string | null
          created_at?: string
          delay_minutes?: number | null
          dest_lat?: number | null
          dest_lon?: number | null
          destination?: string | null
          distance_km?: number | null
          duration_minutes?: number | null
          end_date?: string | null
          end_time?: string | null
          id?: string
          is_public?: boolean
          kind: string
          notes?: string
          origin?: string | null
          origin_lat?: number | null
          origin_lon?: number | null
          owner_id?: string
          seat?: string | null
          service_number?: string | null
          source_key?: string | null
          source_name?: string | null
          start_date?: string | null
          start_time?: string | null
          status?: string
          time_zone?: string | null
          title: string
          track_points?: Json | null
          trip_id?: string | null
          updated_at?: string
          vehicle_type?: string | null
        }
        Update: {
          arrival_time_zone?: string | null
          cabin?: string | null
          carrier?: string | null
          created_at?: string
          delay_minutes?: number | null
          dest_lat?: number | null
          dest_lon?: number | null
          destination?: string | null
          distance_km?: number | null
          duration_minutes?: number | null
          end_date?: string | null
          end_time?: string | null
          id?: string
          is_public?: boolean
          kind?: string
          notes?: string
          origin?: string | null
          origin_lat?: number | null
          origin_lon?: number | null
          owner_id?: string
          seat?: string | null
          service_number?: string | null
          source_key?: string | null
          source_name?: string | null
          start_date?: string | null
          start_time?: string | null
          status?: string
          time_zone?: string | null
          title?: string
          track_points?: Json | null
          trip_id?: string | null
          updated_at?: string
          vehicle_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "travel_itinerary_trip_id_owner_id_fkey"
            columns: ["trip_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "travel_trips"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      travel_memories: {
        Row: {
          body: string
          category: string
          city_key: string
          city_name: string
          country_code: string
          created_at: string
          id: string
          is_cover: boolean
          is_public: boolean
          kind: string
          link_url: string | null
          owner_id: string
          photo_path: string | null
          sort_order: number
          title: string
          trip_id: string | null
          updated_at: string
          visit_id: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string
          category?: string
          city_key: string
          city_name: string
          country_code: string
          created_at?: string
          id?: string
          is_cover?: boolean
          is_public?: boolean
          kind: string
          link_url?: string | null
          owner_id?: string
          photo_path?: string | null
          sort_order?: number
          title: string
          trip_id?: string | null
          updated_at?: string
          visit_id?: string | null
        }
        Update: {
          body?: string
          category?: string
          city_key?: string
          city_name?: string
          country_code?: string
          created_at?: string
          id?: string
          is_cover?: boolean
          is_public?: boolean
          kind?: string
          link_url?: string | null
          owner_id?: string
          photo_path?: string | null
          sort_order?: number
          title?: string
          trip_id?: string | null
          updated_at?: string
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "travel_memories_trip_id_owner_id_fkey"
            columns: ["trip_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "travel_trips"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "travel_memories_visit_id_owner_id_country_code_city_key_fkey"
            columns: ["visit_id", "owner_id", "country_code", "city_key"]
            isOneToOne: false
            referencedRelation: "travel_visits"
            referencedColumns: ["id", "owner_id", "country_code", "city_key"]
          },
          {
            foreignKeyName: "travel_memories_visit_id_owner_id_fkey"
            columns: ["visit_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "travel_visits"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "travel_memories_visit_id_owner_id_trip_id_fkey"
            columns: ["visit_id", "owner_id", "trip_id"]
            isOneToOne: false
            referencedRelation: "travel_visits"
            referencedColumns: ["id", "owner_id", "trip_id"]
          },
        ]
      }
      travel_packing: {
        Row: {
          created_at: string
          id: string
          inventory_id: string | null
          label: string
          owner_id: string
          packed: boolean
          trip_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          inventory_id?: string | null
          label: string
          owner_id?: string
          packed?: boolean
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          inventory_id?: string | null
          label?: string
          owner_id?: string
          packed?: boolean
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_packing_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_packing_trip_id_owner_id_fkey"
            columns: ["trip_id","owner_id"]
            isOneToOne: false
            referencedRelation: "travel_trips"
            referencedColumns: ["id","owner_id"]
          },
        ]
      }
      travel_spots: {
        Row: {
          category: string
          city: string
          created_at: string
          id: string
          lat: number | null
          link_url: string | null
          lon: number | null
          name: string
          owner_id: string
          planned_date: string | null
          trip_id: string | null
          updated_at: string
          visited: boolean
        }
        Insert: {
          category?: string
          city?: string
          created_at?: string
          id?: string
          lat?: number | null
          link_url?: string | null
          lon?: number | null
          name: string
          owner_id?: string
          planned_date?: string | null
          trip_id?: string | null
          updated_at?: string
          visited?: boolean
        }
        Update: {
          category?: string
          city?: string
          created_at?: string
          id?: string
          lat?: number | null
          link_url?: string | null
          lon?: number | null
          name?: string
          owner_id?: string
          planned_date?: string | null
          trip_id?: string | null
          updated_at?: string
          visited?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "travel_spots_trip_id_owner_id_fkey"
            columns: ["trip_id","owner_id"]
            isOneToOne: false
            referencedRelation: "travel_trips"
            referencedColumns: ["id","owner_id"]
          },
        ]
      }
      travel_trip_purposes: {
        Row: { owner_id: string; purpose: string; trip_id: string }
        Insert: { owner_id?: string; purpose: string; trip_id: string }
        Update: { owner_id?: string; purpose?: string; trip_id?: string }
        Relationships: [{
          foreignKeyName: "travel_trip_purposes_trip_id_owner_id_fkey"
          columns: ["trip_id", "owner_id"]
          isOneToOne: true
          referencedRelation: "travel_trips"
          referencedColumns: ["id", "owner_id"]
        }]
      }
      travel_trips: {
        Row: {
          created_at: string
          end_date: string | null
          id: string
          is_public: boolean
          notes: string
          owner_id: string
          start_date: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date?: string | null
          id?: string
          is_public?: boolean
          notes?: string
          owner_id?: string
          start_date?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          id?: string
          is_public?: boolean
          notes?: string
          owner_id?: string
          start_date?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      travel_visits: {
        Row: {
          city_key: string
          city_name: string
          country_code: string
          created_at: string
          end_date: string | null
          id: string
          is_public: boolean
          notes: string
          owner_id: string
          start_date: string | null
          status: string
          trip_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city_key: string
          city_name: string
          country_code: string
          created_at?: string
          end_date?: string | null
          id?: string
          is_public?: boolean
          notes?: string
          owner_id?: string
          start_date?: string | null
          status?: string
          trip_id?: string | null
          updated_at?: string
        }
        Update: {
          city_key?: string
          city_name?: string
          country_code?: string
          created_at?: string
          end_date?: string | null
          id?: string
          is_public?: boolean
          notes?: string
          owner_id?: string
          start_date?: string | null
          status?: string
          trip_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_visits_trip_id_owner_id_fkey"
            columns: ["trip_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "travel_trips"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      tv_show_episodes: {
        Row: {
          rating_edited_at: string | null
          watched_edited_at: string | null
          created_at: string | null
          episode_number: number
          id: number
          imdb_checked_at: string | null
          imdb_id: string | null
          imdb_rating: number | null
          release_date: string | null
          runtime: number | null
          season_id: number | null
          title: string | null
          tmdb_rating: number | null
          tmdb_votes: number | null
          watched: boolean | null
          watched_at: string | null
        }
        ComputedFields: never
        Insert: {
          rating_edited_at?: string | null
          watched_edited_at?: string | null
          created_at?: string | null
          episode_number: number
          id?: number
          imdb_checked_at?: string | null
          imdb_id?: string | null
          imdb_rating?: number | null
          release_date?: string | null
          runtime?: number | null
          season_id?: number | null
          title?: string | null
          tmdb_rating?: number | null
          tmdb_votes?: number | null
          watched?: boolean | null
          watched_at?: string | null
        }
        Update: {
          rating_edited_at?: string | null
          watched_edited_at?: string | null
          created_at?: string | null
          episode_number?: number
          id?: number
          imdb_checked_at?: string | null
          imdb_id?: string | null
          imdb_rating?: number | null
          release_date?: string | null
          runtime?: number | null
          season_id?: number | null
          title?: string | null
          tmdb_rating?: number | null
          tmdb_votes?: number | null
          watched?: boolean | null
          watched_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_show_episodes_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "tv_show_seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_show_seasons: {
        Row: {
          rating_edited_at: string | null
          created_at: string | null
          episodes_checked_at: string | null
          id: number
          release_date: string | null
          release_year: number | null
          scores_checked_at: string | null
          season_number: number
          trailer_checked_at: string | null
          trailer_key: string | null
          tv_show_id: number | null
          watched: boolean | null
        }
        ComputedFields: never
        Insert: {
          rating_edited_at?: string | null
          created_at?: string | null
          episodes_checked_at?: string | null
          id?: number
          release_date?: string | null
          release_year?: number | null
          scores_checked_at?: string | null
          season_number: number
          trailer_checked_at?: string | null
          trailer_key?: string | null
          tv_show_id?: number | null
          watched?: boolean | null
        }
        Update: {
          rating_edited_at?: string | null
          created_at?: string | null
          episodes_checked_at?: string | null
          id?: number
          release_date?: string | null
          release_year?: number | null
          scores_checked_at?: string | null
          season_number?: number
          trailer_checked_at?: string | null
          trailer_key?: string | null
          tv_show_id?: number | null
          watched?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_show_seasons_tv_show_id_fkey"
            columns: ["tv_show_id"]
            isOneToOne: false
            referencedRelation: "tv_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_shows: {
        Row: {
          announced: boolean
          cinema_facts: Json | null
          rating_edited_at: string | null
          additional_franchises: string[]
          backdrop: string | null
          creators: string[] | null
          franchise: string | null
          genre: string | null
          genre_ids: number[] | null
          id: number
          imdb_id: string | null
          imdb_rating: number | null
          imdb_votes: number | null
          joined_shows: NonNullable<Json>
          last_activity_at: string | null
          library_state: string
          metacritic_id: string | null
          metascore: number | null
          origin_country: string[] | null
          original_language: string | null
          overview: string | null
          pinned: boolean
          platform: string
          platforms: string[] | null
          poster: string | null
          release_date: string | null
          rt_id: string | null
          rt_score: number | null
          scores_checked_at: string | null
          status: string | null
          title: string
          tmdb_episode_group_id: string | null
          tmdb_id: number | null
          tmdb_rating: number | null
          tmdb_status: string | null
          tmdb_votes: number | null
          top_cast: string[] | null
          trailer_key: string | null
          watch_links: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          announced?: boolean
          cinema_facts?: Json | null
          rating_edited_at?: string | null
          additional_franchises?: string[]
          backdrop?: string | null
          creators?: string[] | null
          franchise?: string | null
          genre?: string | null
          genre_ids?: number[] | null
          id?: number
          imdb_id?: string | null
          imdb_rating?: number | null
          imdb_votes?: number | null
          joined_shows?: NonNullable<Json>
          last_activity_at?: string | null
          library_state?: string
          metacritic_id?: string | null
          metascore?: number | null
          origin_country?: string[] | null
          original_language?: string | null
          overview?: string | null
          pinned?: boolean
          platform: string
          platforms?: string[] | null
          poster?: string | null
          release_date?: string | null
          rt_id?: string | null
          rt_score?: number | null
          scores_checked_at?: string | null
          status?: string | null
          title: string
          tmdb_episode_group_id?: string | null
          tmdb_id?: number | null
          tmdb_rating?: number | null
          tmdb_status?: string | null
          tmdb_votes?: number | null
          top_cast?: string[] | null
          trailer_key?: string | null
          watch_links?: NonNullable<Json>
        }
        Update: {
          announced?: boolean
          cinema_facts?: Json | null
          rating_edited_at?: string | null
          additional_franchises?: string[]
          backdrop?: string | null
          creators?: string[] | null
          franchise?: string | null
          genre?: string | null
          genre_ids?: number[] | null
          id?: number
          imdb_id?: string | null
          imdb_rating?: number | null
          imdb_votes?: number | null
          joined_shows?: NonNullable<Json>
          last_activity_at?: string | null
          library_state?: string
          metacritic_id?: string | null
          metascore?: number | null
          origin_country?: string[] | null
          original_language?: string | null
          overview?: string | null
          pinned?: boolean
          platform?: string
          platforms?: string[] | null
          poster?: string | null
          release_date?: string | null
          rt_id?: string | null
          rt_score?: number | null
          scores_checked_at?: string | null
          status?: string | null
          title?: string
          tmdb_episode_group_id?: string | null
          tmdb_id?: number | null
          tmdb_rating?: number | null
          tmdb_status?: string | null
          tmdb_votes?: number | null
          top_cast?: string[] | null
          trailer_key?: string | null
          watch_links?: NonNullable<Json>
        }
        Relationships: []
      }
      uk_bank_holidays: {
        Row: {
          date: string
          region: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          date: string
          region: string
          title: string
          updated_at?: string
        }
        Update: {
          date?: string
          region?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      viewing_order_entries: {
        Row: {
          id: number
          media_type: string
          note: string | null
          order_id: number
          position: number
          poster: string | null
          release_date: string | null
          title: string
          tmdb_id: number
        }
        ComputedFields: never
        Insert: {
          id?: never
          media_type: string
          note?: string | null
          order_id: number
          position: number
          poster?: string | null
          release_date?: string | null
          title: string
          tmdb_id: number
        }
        Update: {
          id?: never
          media_type?: string
          note?: string | null
          order_id?: number
          position?: number
          poster?: string | null
          release_date?: string | null
          title?: string
          tmdb_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "viewing_order_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "viewing_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      viewing_orders: {
        Row: {
          created_at: string
          description: string | null
          id: number
          kind: string
          name: string
          tmdb_collection_id: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: never
          kind?: string
          name: string
          tmdb_collection_id?: number | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: never
          kind?: string
          name?: string
          tmdb_collection_id?: number | null
        }
        Relationships: []
      }
      visited_cities: {
        Row: {
          city_name: string
          country_code: string
          created_at: string | null
          dot_col: number
          dot_row: number
          id: number
          lat: number
          lon: number
        }
        ComputedFields: never
        Insert: {
          city_name: string
          country_code: string
          created_at?: string | null
          dot_col: number
          dot_row: number
          id?: number
          lat: number
          lon: number
        }
        Update: {
          city_name?: string
          country_code?: string
          created_at?: string | null
          dot_col?: number
          dot_row?: number
          id?: number
          lat?: number
          lon?: number
        }
        Relationships: []
      }
      visited_countries: {
        Row: {
          country_code: string
          country_name: string
          created_at: string
          flag_url: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          country_code: string
          country_name: string
          created_at?: string
          flag_url?: string | null
          id?: number
        }
        Update: {
          country_code?: string
          country_name?: string
          created_at?: string
          flag_url?: string | null
          id?: number
        }
        Relationships: []
      }
      watchlist_collection_parts: {
        Row: {
          collection_id: number
          poster_path: string | null
          release_date: string | null
          synced_at: string
          title: string
          tmdb_id: number
        }
        ComputedFields: never
        Insert: {
          collection_id: number
          poster_path?: string | null
          release_date?: string | null
          synced_at?: string
          title: string
          tmdb_id: number
        }
        Update: {
          collection_id?: number
          poster_path?: string | null
          release_date?: string | null
          synced_at?: string
          title?: string
          tmdb_id?: number
        }
        Relationships: []
      }
      watchlist_dismissed_suggestions: {
        Row: {
          answered_at: string
          created_at: string
          genre_ids: number[] | null
          id: number
          media: string
          original_language: string | null
          reason: string
          release_year: number | null
          source: string
          tmdb_id: number
        }
        ComputedFields: never
        Insert: {
          answered_at?: string
          created_at?: string
          genre_ids?: number[] | null
          id?: never
          media: string
          original_language?: string | null
          reason?: string
          release_year?: number | null
          source?: string
          tmdb_id: number
        }
        Update: {
          answered_at?: string
          created_at?: string
          genre_ids?: number[] | null
          id?: never
          media?: string
          original_language?: string | null
          reason?: string
          release_year?: number | null
          source?: string
          tmdb_id?: number
        }
        Relationships: []
      }
      watchlist_events: {
        Row: {
          entity_id: number
          entity_type: string
          id: number
          kind: string
          occurred_at: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          entity_id: number
          entity_type: string
          id?: never
          kind: string
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Update: {
          entity_id?: number
          entity_type?: string
          id?: never
          kind?: string
          occurred_at?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      watchlist_not_seen: {
        Row: {
          created_at: string
          id: number
          media: string
          tmdb_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          media: string
          tmdb_id: number
        }
        Update: {
          created_at?: string
          id?: never
          media?: string
          tmdb_id?: number
        }
        Relationships: []
      }
      watchlist_notes: {
        Row: {
          id: number
          movie_id: number | null
          note: string
          tv_show_id: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          movie_id?: number | null
          note: string
          tv_show_id?: number | null
          updated_at?: string
        }
        Update: {
          id?: never
          movie_id?: number | null
          note?: string
          tv_show_id?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "watchlist_notes_movie_id_fkey"
            columns: ["movie_id"]
            isOneToOne: true
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_notes_tv_show_id_fkey"
            columns: ["tv_show_id"]
            isOneToOne: true
            referencedRelation: "tv_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      watchlist_ratings: {
        Row: {
          episode_id: number | null
          id: number
          movie_id: number | null
          rated_at: string
          rating: number
          season_id: number | null
          tv_show_id: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          episode_id?: number | null
          id?: never
          movie_id?: number | null
          rated_at?: string
          rating: number
          season_id?: number | null
          tv_show_id?: number | null
          updated_at?: string
        }
        Update: {
          episode_id?: number | null
          id?: never
          movie_id?: number | null
          rated_at?: string
          rating?: number
          season_id?: number | null
          tv_show_id?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "watchlist_ratings_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "tv_show_episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_ratings_movie_id_fkey"
            columns: ["movie_id"]
            isOneToOne: true
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_ratings_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: true
            referencedRelation: "tv_show_seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_ratings_tv_show_id_fkey"
            columns: ["tv_show_id"]
            isOneToOne: true
            referencedRelation: "tv_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      watchlist_rewatches: {
        Row: {
          created_at: string
          id: number
          movie_id: number | null
          season_number: number | null
          tv_show_id: number | null
          watched_on: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          movie_id?: number | null
          season_number?: number | null
          tv_show_id?: number | null
          watched_on: string
        }
        Update: {
          created_at?: string
          id?: never
          movie_id?: number | null
          season_number?: number | null
          tv_show_id?: number | null
          watched_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "watchlist_rewatches_movie_id_fkey"
            columns: ["movie_id"]
            isOneToOne: false
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_rewatches_tv_show_id_fkey"
            columns: ["tv_show_id"]
            isOneToOne: false
            referencedRelation: "tv_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      watchlist_subscriptions: {
        Row: {
          created_at: string
          platform: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          platform: string
        }
        Update: {
          created_at?: string
          platform?: string
        }
        Relationships: []
      }
      watchlist_wikidata_cache: {
        Row: {
          lookup: string
          results: NonNullable<Json>
          seed_ids: number[]
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          lookup: string
          results: NonNullable<Json>
          seed_ids?: number[]
          synced_at?: string
        }
        Update: {
          lookup?: string
          results?: NonNullable<Json>
          seed_ids?: number[]
          synced_at?: string
        }
        Relationships: []
      }
      weekly_schedule: {
        Row: {
          day_of_week: string
          id: number
          movie_id: number | null
          schedule_mode: string
          scheduled_date: string | null
          tv_show_id: number | null
        }
        ComputedFields: never
        Insert: {
          day_of_week: string
          id?: number
          movie_id?: number | null
          schedule_mode?: string
          scheduled_date?: string | null
          tv_show_id?: number | null
        }
        Update: {
          day_of_week?: string
          id?: number
          movie_id?: number | null
          schedule_mode?: string
          scheduled_date?: string | null
          tv_show_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "weekly_schedule_movie_id_fkey"
            columns: ["movie_id"]
            isOneToOne: false
            referencedRelation: "movies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_schedule_tv_show_id_fkey"
            columns: ["tv_show_id"]
            isOneToOne: false
            referencedRelation: "tv_shows"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      api_usage_by_day: {
        Row: {
          day: string | null
          duration_total_ms: number | null
          endpoint: string | null
          last_at: string | null
          outcome: string | null
          provider: string | null
          requests: number | null
          source: string | null
          status_code: number | null
          timed_requests: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      watchlist_show_last_watched: {
        Row: {
          last_watched_at: string | null
          tv_show_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tv_show_seasons_tv_show_id_fkey"
            columns: ["tv_show_id"]
            isOneToOne: false
            referencedRelation: "tv_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      watchlist_tv_library: {
        Row: {
          additional_franchises: string[]
          announced: boolean
          franchise: string | null
          genre: string | null
          genre_ids: number[] | null
          id: number
          imdb_id: string | null
          imdb_rating: number | null
          imdb_votes: number | null
          joined_shows: NonNullable<Json>
          last_activity_at: string | null
          library_state: string
          metacritic_id: string | null
          metascore: number | null
          origin_country: string[] | null
          original_language: string | null
          packed_seasons: Json
          platform: string
          platforms: string[] | null
          poster: string | null
          release_date: string | null
          rt_id: string | null
          rt_score: number | null
          status: string | null
          title: string
          tmdb_id: number | null
          tmdb_rating: number | null
          tmdb_votes: number | null
          watch_links: NonNullable<Json>
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      capture_finance_snapshots: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      check_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      discovery_feedback: {
        Args: { p_cutoff: string; p_known: string[] }
        Returns: Json
      }
      edit_watchlist_franchise_membership: {
        Args: {
          p_add: boolean
          p_id: number
          p_media_type: string
          p_name: string
        }
        Returns: string[]
      }
      finance_transaction_snapshot: {
        Args: { p_profile_id: string }
        Returns: Json
      }
      get_api_status: {
        Args: { p_groups: Json }
        Returns: Omit<Database["public"]["Tables"]["api_usage_events"]["Row"], "error_message" | "trace_id">[]
      }
      get_backfill_progress: {
        Args: { p_live_only?: boolean }
        Returns: Json
      }
      get_episode_rating_audit: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_scheduled_jobs: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          duration_ms: number | null
          evidence: string | null
          items: number | null
          job: string
          outcome: string | null
          schedule: string
          started_at: string | null
        }[]
      }
      run_scheduled_job: {
        Args: { p_job: string }
        Returns: number
      }
      get_storage_usage: {
        Args: Record<PropertyKey, never>
        Returns: { bytes: number; items: number | null; kind: string; name: string }[]
      }
      get_active_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: {
          count: number
          key: string
          window_start: string
        }[]
      }
      import_watch_history: {
        Args: {
          p_episodes?: Json
          p_movies?: Json
          p_seasons?: Json
          p_shows?: Json
        }
        Returns: Json
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      join_tv_show: {
        Args: { p_id: number; p_title: string; p_tmdb_id: number }
        Returns: undefined
      }
      part_tv_show: {
        Args: { p_id: number; p_tmdb_id: number }
        Returns: number | null
      }
      pin_title: {
        Args: { p_movie_id?: number; p_tv_show_id?: number }
        Returns: undefined
      }
      prune_unowned_tv_episodes: {
        Args: { p_ids: number[] }
        Returns: number[]
      }
      prune_unowned_tv_seasons: { Args: { p_ids: number[] }; Returns: number[] }
      reorder_viewing_order: {
        Args: { p_entry_ids: number[]; p_order_id: number }
        Returns: undefined
      }
      save_finance_transaction_split: {
        Args: {
          p_parts: Json
          p_profile_id: string
          p_transaction_id: string
        }
        Returns: undefined
      }
      save_inventory_item: {
        Args: { p_details: Json; p_id: string; p_item: Json }
        Returns: Database["public"]["Tables"]["inventory_items"]["Row"]
        SetofOptions: {
          from: "*"
          to: "inventory_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_inventory_kit: {
        Args: { p_id: string; p_items: string[]; p_name: string }
        Returns: undefined
      }
      set_critic_links: {
        Args: { p_movies: Json; p_shows: Json }
        Returns: number
      }
      set_season_omdb_scores: {
        Args: { p_checked_at: string; p_episodes: Json; p_season_id: number }
        Returns: undefined
      }
      set_watch_links: {
        Args: { p_movies: Json; p_shows: Json }
        Returns: number
      }
      replay_watchlist_edit: {
        Args: {
          p_at?: string | null
          p_edited_at: string
          p_ids: number[]
          p_kind: string
          p_owner: string
          p_rating?: number | null
          p_watched?: boolean
          p_when?: string
        }
        Returns: number
      }
      set_watched: {
        Args: {
          p_at?: string
          p_ids: number[]
          p_kind: string
          p_watched: boolean
          p_when?: string
        }
        Returns: number
      }
      travel_restore_plan: { Args: { payload: Json }; Returns: Json }
      travel_restore: { Args: { payload: Json }; Returns: Json }
      valid_watchlist_franchise_names: {
        Args: { p_names: string[] }
        Returns: boolean
      }
    }
    Enums: {
      content_type:
        | "inventory"
        | "link"
        | "book"
        | "article"
        | "creator"
        | "photo"
        | "recipe"
        | "belief"
        | "inspiration"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      content_type: [
        "inventory",
        "link",
        "book",
        "article",
        "creator",
        "photo",
        "recipe",
        "belief",
        "inspiration",
      ],
    },
  },
} as const
