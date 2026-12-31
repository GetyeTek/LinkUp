-- AUTO-GENERATED SCHEMA DUMP
-- Date: 2026-12-31T17:37:00.375Z

-- ========================
-- TABLES & COLUMNS
-- ========================
Table: amharic_note_pages
note_id (uuid), id (uuid), section_id (text), section_title (text), course_code (text), short_title (text), keywords (ARRAY), html_content (text), page_type (text), thumbnail_svg (text), updated_at (timestamp with time zone), created_at (timestamp with time zone), is_free_override (boolean), is_published (boolean), byte_size (integer), book_pages (ARRAY), page_number (integer), chapter_num (integer)

Table: amharic_notes
plan_summary (text), model (text), id (uuid), chapter_num (integer), total_pages (integer), is_published (boolean), is_free_override (boolean), metadata (jsonb), created_at (timestamp with time zone), updated_at (timestamp with time zone), course_code (text), chapter_title (text), source_file (text), thumbnail_svg (text)

Table: api_keys
id (bigint), is_active (boolean), last_used_at (timestamp with time zone), api_key (text), service (text), name (text), cooldown_until (timestamp with time zone), is_model_selective (boolean), created_at (timestamp with time zone)

Table: asset_upload_queue
file_path (text), created_at (timestamp with time zone), updated_at (timestamp with time zone), zip_name (text), error_message (text), status (text), image_name (text), book_name (text), id (bigint)

Table: book_audio_lessons
id (uuid), sections_manifest (jsonb), updated_at (timestamp with time zone), created_at (timestamp with time zone), word_timestamps (jsonb), cue_timeline (jsonb), book_id (uuid), page_number (integer), duration_seconds (numeric), raw_transcribe_output (text), chapter_title (text), course_code (text), audio_url (text), script_raw (text), section_title (text), status (text), error_message (text), sanity_check (jsonb)

Table: book_flashcard_progress
metadata (jsonb), created_at (timestamp with time zone), updated_at (timestamp with time zone), locked_until (timestamp with time zone), cards_generated (integer), end_page (integer), start_page (integer), book_id (uuid), id (uuid), error_message (text), status (text), section_title (text), chapter_title (text), book_title (text), course_code (text)

Table: book_pages
page_key (text), page_number (integer), book_id (uuid), content_json (jsonb), id (uuid), created_at (timestamp with time zone), manual_flag (text)

Table: book_progress
status (text), pdf_name (text), error_message (text), updated_at (timestamp with time zone), page_number (integer), id (uuid), created_at (timestamp with time zone)

Table: book_question_links
id (uuid), created_at (timestamp with time zone), similarity_score (double precision), question_id (uuid), chunk_id (uuid)

Table: book_results
page_number (integer), result_json (jsonb), created_at (timestamp with time zone), id (uuid), pdf_name (text)

Table: books
course_code (text), id (uuid), created_at (timestamp with time zone), toc (jsonb), page_offset (integer), prefix (text), friendly_name (text), icon (text), custom_css (text), ai_explore_enabled (boolean), is_published (boolean), author (text), cover_url (text), category (text), title (text)

Table: campus_channels
is_active (boolean), created_at (timestamp with time zone), telegram_peer_id (bigint), is_private (boolean), members_data (jsonb), last_extracted_at (timestamp with time zone), channel_title (text), channel_handle (text), id (uuid), last_scraped_id (bigint)

Table: campus_feed
full_text (text), channel_handle (text), telegram_id (bigint), id (uuid), image_url (text), sender_id (bigint), metadata (jsonb), created_at (timestamp with time zone), telegram_timestamp (timestamp with time zone), sender_name (text), sender_username (text)

Table: cheat_sheet_pages
is_free_override (boolean), section_id (text), section_title (text), short_title (text), id (uuid), sheet_id (uuid), chapter_num (integer), page_number (integer), book_pages (ARRAY), byte_size (integer), course_code (text), is_published (boolean), created_at (timestamp with time zone), updated_at (timestamp with time zone), page_type (text), html_content (text), keywords (ARRAY), thumbnail_svg (text)

Table: cheat_sheets
total_pages (integer), chapter_num (integer), source_file (text), thumbnail_svg (text), model (text), id (uuid), chapter_title (text), is_free_override (boolean), metadata (jsonb), plan_summary (text), created_at (timestamp with time zone), updated_at (timestamp with time zone), course_code (text), is_published (boolean)

Table: chunks
document_id (uuid), created_at (timestamp with time zone), page_number (integer), embedding (USER-DEFINED), toc_node_id (uuid), prev_chunk_id (uuid), next_chunk_id (uuid), chunk_index (integer), chunk_text (text), id (uuid)

Table: conduit_favorites
target_id (text), created_at (timestamp with time zone), metadata (jsonb), id (uuid), category (text), repo_name (text)

Table: conduit_history
repo_name (text), conduit_id (integer), sha (text), title (text), type (text), meta (text), note (text), id (uuid), created_at (timestamp with time zone), ops (jsonb)

Table: conduit_logs
data (jsonb), created_at (timestamp with time zone), repo_name (text), type (text), id (uuid)

Table: conversation_members
last_read_at (timestamp with time zone), user_id (uuid), role (USER-DEFINED), conversation_id (uuid), id (uuid), muted_until (timestamp with time zone), created_at (timestamp with time zone)

Table: conversations
owner_id (uuid), created_at (timestamp with time zone), type (USER-DEFINED), avatar_url (text), id (uuid), title (character varying), metadata (jsonb), last_message_at (timestamp with time zone)

Table: course_flashcards
chapter_num (integer), is_published (boolean), hint (text), memory_hook (text), front (text), keywords (ARRAY), card_key (text), back (text), section_id (text), card_type (text), difficulty (text), course_code (text), chapter_title (text), section_title (text), id (uuid), book_id (uuid), ref_page (integer), created_at (timestamp with time zone), book_pages (ARRAY)

Table: course_note_requests
created_at (timestamp with time zone), language (text), course_code (text), id (uuid), user_id (uuid)

Table: course_visual_assets
section_tag (text), course_code (text), image_url (text), metadata (jsonb), created_at (timestamp with time zone), asset_type (text), storage_path (text), updated_at (timestamp with time zone), unit_number (integer), content_payload (text), title (text), id (text)

Table: course_visual_notebooks
updated_at (timestamp with time zone), scoped_css (text), html_body (text), topic_title (text), language (text), course_code (text), short_title (text), section_id (text), chapter_title (text), keywords (ARRAY), id (uuid), page_number (integer), is_free_override (boolean), chapter_number (integer), is_published (boolean), metadata (jsonb), created_at (timestamp with time zone)

Table: courses
code (text), id (uuid), department_id (uuid), name (text), created_at (timestamp with time zone)

Table: departments
name (text), id (uuid), created_at (timestamp with time zone)

Table: documents
status (text), page_count (integer), storage_path (text), file_name (text), id (uuid), user_id (uuid), chunk_count (integer), created_at (timestamp with time zone), last_processed_at (timestamp with time zone)

Table: embedding_progress
page_number (integer), locked_until (timestamp with time zone), updated_at (timestamp with time zone), book_id (uuid), error_message (text), block_index (integer), status (text), id (uuid)

Table: exams
university_id (uuid), general_instructions (text), program (text), date (text), exam_type (text), id (uuid), time_allowed_minutes (integer), total_marks (numeric), constants_provided (jsonb), exam_quality_notes (jsonb), media_summary (jsonb), created_at (timestamp with time zone), course_id (uuid)

Table: extracted_events
source_ids (ARRAY), event_date (timestamp with time zone), channel_id (uuid), id (uuid), created_at (timestamp with time zone), is_active (boolean), event_type (text), description (text), title (text)

Table: featured_events
button_text (text), weight (integer), tag_color (text), tag_text (text), image_url (text), body (text), title (text), html_content (text), action_type (text), button_color (text), id (uuid), app_route (jsonb), is_active (boolean), created_at (timestamp with time zone), metadata (jsonb), external_url (text)

Table: gemini_429_log
body (text), created_at (timestamp with time zone), id (bigint), model_id (text), key_id (bigint)

Table: gemini_error_log
kind (text), message (text), error_status (text), model_id (text), http_status (integer), api_key_id (bigint), created_at (timestamp with time zone), id (bigint)

Table: gemini_key_usage
model_id (text), success_count (integer), bucket (timestamp with time zone), key_id (bigint)

Table: gemini_mode_config
breaker_window_s (integer), breaker_fail_threshold (integer), updated_at (timestamp with time zone), first_chunk_timeout_ms (integer), breaker_cooldown_s (integer), enabled (boolean), id (integer), probe_pct (numeric), min_success_rate (numeric), ladder_budget_ms (integer)

Table: gemini_model_ladder
fail_count (integer), needs_non_selective (boolean), enabled (boolean), tier (integer), power_rank (integer), model_id (text), notes (text), fail_window_start (timestamp with time zone), cooldown_until (timestamp with time zone)

Table: gemini_model_stats
bucket (timestamp with time zone), c_timeout (integer), ttft_sum_ms (bigint), total_sum_ms (bigint), c503 (integer), successes (integer), c429 (integer), c_error (integer), c_loop (integer), attempts (integer), model_id (text)

Table: linkoin_transactions
user_id (uuid), amount (integer), created_at (timestamp with time zone), idempotency_key (text), description (text), transaction_type (text), id (uuid)

Table: live_stage_questions
conversation_id (uuid), id (uuid), sender_id (uuid), created_at (timestamp with time zone), is_pinned (boolean), text (text), status (text)

Table: live_study_sessions
id (uuid), layout_blueprint (jsonb), course_name (text), compiled_answers (jsonb), lecture_chunks (jsonb), lesson_topic (text), raw_source_text (text), last_updated_at (timestamp with time zone), active_user_ids (ARRAY), conversation_id (uuid), generation_state (text)

Table: math_audio_lessons
id (uuid), status (text), audio_url (text), raw_transcribe_output (text), error_message (text), source_type (text), source_id (text), script_raw (text), title (text), course_code (text), updated_at (timestamp with time zone), created_at (timestamp with time zone), sanity_check (jsonb), word_timestamps (jsonb), cue_timeline (jsonb), duration_seconds (numeric), lesson_json (jsonb)

Table: messages
is_edited (boolean), id (uuid), conversation_id (uuid), sender_id (uuid), attachments (jsonb), created_at (timestamp with time zone), reply_to_id (uuid), forward_meta (jsonb), text (text)

Table: micro_lesson_images
image_url (text), image_index (integer), chapter_title (text), script_number (integer), archive_file (text), metadata (jsonb), book_pages (ARRAY), filename (text), section_id (text), chapter_number (integer), mime_type (text), storage_path (text), micro_lesson_id (uuid), id (uuid), course_code (text), bounds_json (jsonb), prompt_json (jsonb), updated_at (timestamp with time zone), size_bytes (integer), height (integer), width (integer), created_at (timestamp with time zone), keywords (ARRAY), section_ids (ARRAY), release_tag (text), section_title (text)

Table: micro_lessons
external_image_requests (jsonb), bounds_manifest (jsonb), html_assets (jsonb), script_number (integer), chapter_number (integer), id (uuid), keywords (ARRAY), section_ids (ARRAY), section_id (text), error_message (text), status (text), raw_transcribe_output (text), audio_url (text), script_raw (text), source_script_file (text), section_title (text), chapter_title (text), course_code (text), metadata (jsonb), book_pages (ARRAY), updated_at (timestamp with time zone), created_at (timestamp with time zone), sanity_check (jsonb), word_timestamps (jsonb), sections_manifest (jsonb), cue_timeline (jsonb), duration_seconds (numeric), asset_summary (jsonb)

Table: migration_progress
processed_at (timestamp with time zone), pdf_name (text), remote_id (text), id (uuid), error_message (text), status (text), page_index (text)

Table: migration_sync_state
current_offset (integer), last_run_at (timestamp with time zone), id (integer)

Table: miron_bridge_config
busy_message (text), max_sessions_per_phone (integer), system_prompt_hash (text), model_slug (text), system_prompt_title (text), id (integer), system_prompt_version (integer), enabled (boolean), updated_at (timestamp with time zone), fallback_enabled (boolean), worker_secret (text)

Table: miron_bridge_jobs
system_prompt_title (text), error_message (text), claimed_at (timestamp with time zone), created_at (timestamp with time zone), system_prompt_version (integer), history (jsonb), thread_id (text), preferred_worker_id (text), worker_id (text), status (text), prompt (text), context (text), mode (text), completed_at (timestamp with time zone), lang (text), system_prompt (text), model_slug (text), id (uuid), user_id (uuid)

Table: miron_bridge_workers
sticky_threads (jsonb), last_heartbeat_at (timestamp with time zone), created_at (timestamp with time zone), label (text), profile_id (text), max_slots (integer), active_slots (integer), status (text), worker_id (text)

Table: miron_memories
created_at (timestamp with time zone), updated_at (timestamp with time zone), pinned (boolean), importance (integer), steps_json (jsonb), id (text), memory_type (text), title (text), content (text), tags (ARRAY), worthiness_reason (text), use_count (integer), expires_at (timestamp with time zone), last_used_at (timestamp with time zone)

Table: miron_messages
text (text), role (text), flashcards (jsonb), created_at (timestamp with time zone), ui_command (jsonb), quizzes (jsonb), snapshots (jsonb), user_id (uuid), thread_id (uuid), id (uuid), a2ui_surfaces (jsonb), audio_url (text), thought_process (text)

Table: miron_sessions
ended_at (timestamp with time zone), open_loops (jsonb), started_at (timestamp with time zone), rolling_summary (text), id (text), updated_at (timestamp with time zone), turn_count (integer), completed_actions (jsonb)

Table: miron_threads
title (text), id (uuid), user_id (uuid), is_pinned (boolean), last_message_at (timestamp with time zone), created_at (timestamp with time zone), updated_at (timestamp with time zone), course_code (text), context_passage (text)

Table: news_feed
created_at (timestamp with time zone), channel (text), is_ad (boolean), title (text), snippet (text), full_text (text), image_url (text), post_url (text), id (bigint), telegram_id (bigint), telegram_timestamp (timestamp with time zone), category (text)

Table: notifications
is_read (boolean), id (uuid), user_id (uuid), action_data (jsonb), created_at (timestamp with time zone), type (text), title (text), description (text), insight (text), icon (text)

Table: payment_submissions
id (uuid), rejection_reason (text), status (text), updated_at (timestamp with time zone), credits_applied (integer), discount_applied (numeric), screenshot_url (text), sms_text (text), user_id (uuid), created_at (timestamp with time zone), amount (integer), plan (text), payment_method (text), transaction_ref (text)

Table: peer_questions
user_id (uuid), created_at (timestamp with time zone), body (text), title (text), id (uuid), course_tag (text), replies_count (integer)

Table: poll_votes
id (uuid), user_id (uuid), option_index (integer), created_at (timestamp with time zone), message_id (uuid)

Table: profiles
last_username_change_at (timestamp with time zone), last_seen_at (timestamp with time zone), updated_at (timestamp with time zone), show_on_leaderboard (boolean), pro_expires_at (timestamp with time zone), is_pro (boolean), class_id (uuid), enrolled_courses (ARRAY), sex (text), id (uuid), last_streak_update (date), linkoin_balance (integer), freshman_stream (text), department (text), username (text), level (text), avatar_url (text), full_name (text), longest_streak (integer), current_streak (integer), registered_with_telegram (boolean), telegram_id (bigint), university_id (uuid), telegram_username (text), theme (text), bio (text), phone (text), program (text), target_department (text), year (text)

Table: question_book_mappings
id (uuid), status (text), error_message (text), created_at (timestamp with time zone), question_id (uuid), book_id (uuid), is_valid (boolean), processed_at (timestamp with time zone), content_index (integer), snippet (text), page_key (text)

Table: question_processing_progress
processed_at (timestamp with time zone), error_message (text), status (text), created_at (timestamp with time zone), book_id (uuid), question_id (uuid)

Table: question_reports
id (uuid), status (text), source (text), created_at (timestamp with time zone), question_id (uuid), report_text (text)

Table: questions
question_type (text), embedding_status (text), explanation (text), id (uuid), section_id (uuid), points (numeric), options (jsonb), matching_data (jsonb), media (jsonb), transcription_quality (jsonb), question_order (integer), created_at (timestamp with time zone), retry_count (integer), embedding (USER-DEFINED), text (text), correct_answer (jsonb), question_number (text)

Table: referrals
status (text), referrer_id (uuid), referee_id (uuid), id (uuid), created_at (timestamp with time zone)

Table: sections
title (text), instructions (text), section_order (integer), created_at (timestamp with time zone), shared_context (jsonb), total_points (numeric), exam_id (uuid), id (uuid)

Table: squad_bans
banned_until (timestamp with time zone), user_id (uuid), created_at (timestamp with time zone), id (uuid), conversation_id (uuid)

Table: study_content_items
summary_model (text), embedding_model (text), content_hash (text), summary (text), summary_status (text), chapter_title (text), search_text (text), keywords (ARRAY), thumbnail_url (text), summary_error (text), summary_updated_at (timestamp with time zone), summary_locked_until (timestamp with time zone), summary_attempts (integer), id (uuid), chapter_num (integer), section_order (integer), duration_seconds (integer), book_pages (ARRAY), deep_link (jsonb), meta (jsonb), embedding (USER-DEFINED), is_active (boolean), indexed_at (timestamp with time zone), updated_at (timestamp with time zone), subtitle (text), title (text), item_type (text), source_table (text), source_id (text), sub_key (text), course_code (text), section_tag (text)

Table: study_content_links
reasons (jsonb), score (real), semantic_score (real), to_item_id (uuid), keyword_score (real), structure_score (real), page_score (real), from_item_id (uuid), updated_at (timestamp with time zone)

Table: system_config
value (jsonb), key (text)

Table: telegram_login_tokens
telegram_id (bigint), created_at (timestamp with time zone), token_hash (text), expires_at (timestamp with time zone), id (uuid), metadata (jsonb)

Table: universities
icon (text), short_name (text), name (text), id (uuid), created_at (timestamp with time zone)

Table: user_content_activity
is_completed (boolean), completed_at (timestamp with time zone), last_opened_at (timestamp with time zone), item_id (uuid), progress_seconds (integer), progress_pct (smallint), impression_count (integer), skip_count (integer), updated_at (timestamp with time zone), duration_seconds (integer), user_id (uuid), open_count (integer)

Table: user_course_progress
section_title (text), furthest_page (integer), user_id (uuid), last_read_at (timestamp with time zone), id (uuid), book_id (uuid), current_page (integer), reading_seconds (integer), updated_at (timestamp with time zone), created_at (timestamp with time zone), completion_pct (numeric), course_code (text), chapter_title (text)

Table: user_course_state
user_id (uuid), last_interacted_at (timestamp with time zone), signals (jsonb), id (uuid), checkpoints (jsonb), updated_at (timestamp with time zone), mastery_pct (smallint), course_code (text), current_chapter_num (integer), quest_status (text), starting_chapter_num (integer), created_at (timestamp with time zone)

Table: user_custom_flashcards
user_id (uuid), ref (text), course_code (text), id (uuid), back (text), is_mistake (boolean), created_at (timestamp with time zone), chapter_title (text), front (text)

Table: user_daily_telemetry
total_active_seconds (integer), time_home_seconds (integer), updated_at (timestamp with time zone), id (uuid), user_id (uuid), time_exam_seconds (integer), time_books_seconds (integer), total_interactions (integer), time_miron_seconds (integer), date (date), time_connect_seconds (integer), time_discover_seconds (integer)

Table: user_device_seats
device_type (text), device_id (text), last_active_at (timestamp with time zone), is_primary (boolean), user_id (uuid), id (uuid), created_at (timestamp with time zone), last_lease_at (timestamp with time zone), device_name (text)

Table: user_flashcard_reviews
id (uuid), user_id (uuid), card_id (uuid), review_count (integer), next_review_at (timestamp with time zone), last_reviewed_at (timestamp with time zone), card_type (text), difficulty (text)

Table: user_flashcard_srs
ease_factor (numeric), card_type (text), lapses (integer), state (text), user_id (uuid), card_id (uuid), interval_days (numeric), repetitions (integer), last_reviewed_at (timestamp with time zone), next_review_at (timestamp with time zone)

Table: user_mistake_flashcards
user_id (uuid), created_at (timestamp with time zone), reference_info (text), back (text), front (text), course_code (text), id (uuid), source_question_id (uuid)

Table: user_question_attempts
source_type (text), source_id (text), attempted_at (timestamp with time zone), is_correct (boolean), user_answer (jsonb), question_snapshot (jsonb), question_id (uuid), user_id (uuid), id (uuid), course_code (text), topic_tag (text)

-- ========================
-- RLS POLICIES
-- ========================
Table: profiles | Policy: Allow update for owners | Cmd: UPDATE | Using: (auth.uid() = id)
Table: conversation_members | Policy: Members visibility | Cmd: SELECT | Using: (is_member_of(conversation_id) OR (user_id = auth.uid()))
null
Table: messages | Policy: Users can update their own messages | Cmd: UPDATE | Using: (auth.uid() = sender_id)
Table: messages | Policy: Users can delete their own messages | Cmd: DELETE | Using: (auth.uid() = sender_id)
Table: user_question_attempts | Policy: Users can read their own attempts | Cmd: SELECT | Using: (auth.uid() = user_id)
Table: exams | Policy: Auth read only | Cmd: SELECT | Using: ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.is_pro = true) AND ((p.pro_expires_at IS NULL) OR (p.pro_expires_at > now()))))) OR (NOT (EXISTS ( SELECT 1
   FROM ( SELECT e.id,
            (row_number() OVER (PARTITION BY e.university_id, e.course_id ORDER BY e.date DESC NULLS LAST, e.exam_type, e.id) - 1) AS rk
           FROM exams e) ranked
  WHERE ((ranked.id = exams.id) AND ((ranked.rk % (4)::bigint) <> 0))))))
Table: news_feed | Policy: Allow public read access | Cmd: SELECT | Using: true
Table: conversations | Policy: Owners can update their squads | Cmd: UPDATE | Using: (auth.uid() = owner_id)
Table: conversations | Policy: Owners can delete their squads | Cmd: DELETE | Using: (auth.uid() = owner_id)
Table: messages | Policy: Dynamic Read Access for Messages | Cmd: SELECT | Using: ((EXISTS ( SELECT 1
   FROM conversation_members
  WHERE ((conversation_members.conversation_id = messages.conversation_id) AND (conversation_members.user_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM conversations
  WHERE ((conversations.id = messages.conversation_id) AND ((conversations.metadata ->> 'privacy'::text) = 'public'::text)))))
Table: cheat_sheet_pages | Policy: Deny direct public read on cheat_sheet_pages | Cmd: SELECT | Using: false
Table: conversations | Policy: Dynamic Read Access for Conversations | Cmd: SELECT | Using: (((metadata ->> 'privacy'::text) = 'public'::text) OR (auth.uid() = owner_id) OR (EXISTS ( SELECT 1
   FROM conversation_members
  WHERE ((conversation_members.conversation_id = conversations.id) AND (conversation_members.user_id = auth.uid())))))
Table: books | Policy: Auth read only | Cmd: SELECT | Using: (auth.role() = 'authenticated'::text)
Table: book_pages | Policy: Auth read only | Cmd: SELECT | Using: (auth.role() = 'authenticated'::text)
Table: courses | Policy: Auth read only | Cmd: SELECT | Using: (auth.role() = 'authenticated'::text)
null
null
Table: profiles | Policy: Sensitive data visibility | Cmd: SELECT | Using: (auth.uid() = id)
Table: profiles | Policy: Users can delete their own profile | Cmd: DELETE | Using: (auth.uid() = id)
Table: conversation_members | Policy: Users can update their own conversation member status | Cmd: UPDATE | Using: (auth.uid() = user_id)
null
Table: peer_questions | Policy: Public read peer_questions | Cmd: SELECT | Using: true
null
Table: notifications | Policy: Users can read own notifications | Cmd: SELECT | Using: (auth.uid() = user_id)
Table: notifications | Policy: Users can update own notifications | Cmd: UPDATE | Using: (auth.uid() = user_id)
Table: featured_events | Policy: Public read featured_events | Cmd: SELECT | Using: (is_active = true)
Table: live_study_sessions | Policy: Public read active sessions | Cmd: SELECT | Using: true
null
null
Table: course_visual_notebooks | Policy: Deny direct public read on visual course notebooks | Cmd: SELECT | Using: false
null
Table: live_stage_questions | Policy: Hostess can update live questions | Cmd: UPDATE | Using: (auth.uid() = ( SELECT ((conversations.metadata ->> 'live_host_id'::text))::uuid AS uuid
   FROM conversations
  WHERE (conversations.id = live_stage_questions.conversation_id)))
null
Table: user_daily_telemetry | Policy: Users can update their own telemetry | Cmd: UPDATE | Using: (auth.uid() = user_id)
Table: user_daily_telemetry | Policy: Users can read their own telemetry | Cmd: SELECT | Using: (auth.uid() = user_id)
Table: amharic_notes | Policy: Deny direct public read on amharic_notes | Cmd: SELECT | Using: false
Table: live_stage_questions | Policy: Hostess can delete live questions | Cmd: DELETE | Using: (auth.uid() = ( SELECT ((conversations.metadata ->> 'live_host_id'::text))::uuid AS uuid
   FROM conversations
  WHERE (conversations.id = live_stage_questions.conversation_id)))
Table: messages | Policy: Admins and Owners can delete any group messages | Cmd: DELETE | Using: (EXISTS ( SELECT 1
   FROM conversation_members cm
  WHERE ((cm.conversation_id = messages.conversation_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::member_role, 'admin'::member_role])))))
Table: live_study_sessions | Policy: Hosts can manage live sessions | Cmd: ALL | Using: (EXISTS ( SELECT 1
   FROM conversation_members cm
  WHERE ((cm.conversation_id = live_study_sessions.conversation_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::member_role, 'admin'::member_role])))))
Table: live_stage_questions | Policy: Members can read live questions | Cmd: SELECT | Using: is_member_of(conversation_id)
Table: poll_votes | Policy: Public read for poll votes | Cmd: SELECT | Using: true
Table: linkoin_transactions | Policy: Users can view their own transactions | Cmd: SELECT | Using: (auth.uid() = user_id)
Table: referrals | Policy: Users can view their own referrals | Cmd: SELECT | Using: ((auth.uid() = referrer_id) OR (auth.uid() = referee_id))
Table: user_course_progress | Policy: Users can read own course progress | Cmd: SELECT | Using: (auth.uid() = user_id)
Table: user_course_progress | Policy: Users can insert/update own course progress | Cmd: ALL | Using: (auth.uid() = user_id)
Table: miron_threads | Policy: Users can manage their own miron threads | Cmd: ALL | Using: (auth.uid() = user_id)
Table: miron_messages | Policy: Users can manage their own miron messages | Cmd: ALL | Using: (auth.uid() = user_id)
Table: payment_submissions | Policy: Users can view their own payment submissions | Cmd: SELECT | Using: (auth.uid() = user_id)
null
Table: payment_submissions | Policy: Users can update their pending payment submissions | Cmd: UPDATE | Using: ((auth.uid() = user_id) AND (status = 'pending'::text))
Table: amharic_note_pages | Policy: Deny direct public read on amharic_note_pages | Cmd: SELECT | Using: false
Table: user_device_seats | Policy: Users can manage own device seats | Cmd: ALL | Using: (auth.uid() = user_id)
Table: user_mistake_flashcards | Policy: Users can manage their own mistake flashcards | Cmd: ALL | Using: (auth.uid() = user_id)
Table: user_flashcard_reviews | Policy: Users can manage their own flashcard reviews | Cmd: ALL | Using: (auth.uid() = user_id)
Table: book_flashcard_progress | Policy: Allow authenticated read for bfp | Cmd: SELECT | Using: (auth.role() = 'authenticated'::text)
Table: user_flashcard_srs | Policy: Users manage their own flashcard SRS | Cmd: ALL | Using: (auth.uid() = user_id)
Table: user_custom_flashcards | Policy: Users own their custom flashcards | Cmd: ALL | Using: (auth.uid() = user_id)
Table: telegram_login_tokens | Policy: Deny all public access to telegram_login_tokens | Cmd: ALL | Using: false
null
Table: sections | Policy: Auth read only | Cmd: SELECT | Using: (EXISTS ( SELECT 1
   FROM exams e
  WHERE (e.id = sections.exam_id)))
Table: questions | Policy: Auth read only | Cmd: SELECT | Using: (EXISTS ( SELECT 1
   FROM sections s
  WHERE (s.id = questions.section_id)))
Table: course_flashcards | Policy: Allow authenticated read for course_flashcards | Cmd: SELECT | Using: ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.is_pro = true) AND ((p.pro_expires_at IS NULL) OR (p.pro_expires_at > now()))))) OR (NOT (EXISTS ( SELECT 1
   FROM ( SELECT bfp.chapter_title AS ch_title,
            (row_number() OVER (ORDER BY (min(bfp.start_page))) - 1) AS ch_idx,
            count(*) OVER () AS total_ch
           FROM book_flashcard_progress bfp
          WHERE ((bfp.course_code = course_flashcards.course_code) AND (bfp.cards_generated > 0))
          GROUP BY bfp.chapter_title) oc
  WHERE ((oc.ch_title = course_flashcards.chapter_title) AND (oc.ch_idx >= (oc.total_ch - LEAST((oc.total_ch - 1), ((ceil(((oc.total_ch)::numeric * 0.7)))::integer)::bigint))))))))
Table: course_note_requests | Policy: Users can delete their own course_note_requests | Cmd: DELETE | Using: (auth.uid() = user_id)
Table: course_note_requests | Policy: Allow public read access to course_note_requests | Cmd: SELECT | Using: true
null
Table: course_visual_assets | Policy: Public read course_visual_assets | Cmd: SELECT | Using: true
Table: course_visual_assets | Policy: Service role manage course_visual_assets | Cmd: ALL | Using: true
Table: book_audio_lessons | Policy: Allow authenticated read for ready audio lessons | Cmd: SELECT | Using: (status = 'ready'::text)
Table: math_audio_lessons | Policy: Allow authenticated read for ready math lessons | Cmd: SELECT | Using: (status = 'ready'::text)
Table: micro_lessons | Policy: Allow authenticated read for ready micro lessons | Cmd: SELECT | Using: (status = 'ready'::text)
Table: cheat_sheets | Policy: Deny direct public read on cheat_sheets | Cmd: SELECT | Using: false
Table: study_content_items | Policy: Auth read active study content items | Cmd: SELECT | Using: ((auth.role() = 'authenticated'::text) AND (is_active = true))
Table: study_content_items | Policy: Service role manages study content items | Cmd: ALL | Using: (auth.role() = 'service_role'::text)
Table: study_content_links | Policy: Auth read study content links | Cmd: SELECT | Using: (auth.role() = 'authenticated'::text)
Table: study_content_links | Policy: Service role manages study content links | Cmd: ALL | Using: (auth.role() = 'service_role'::text)
Table: user_content_activity | Policy: Users manage own content activity | Cmd: ALL | Using: (auth.uid() = user_id)
Table: micro_lesson_images | Policy: Deny direct public read on micro_lesson_images | Cmd: SELECT | Using: false
Table: micro_lesson_images | Policy: Service role manages micro_lesson_images | Cmd: ALL | Using: true
Table: user_course_state | Policy: Users can manage own course state | Cmd: ALL | Using: (auth.uid() = user_id)

-- ========================
-- FUNCTIONS & RPCs
-- ========================
-- Function: generate_telegram_link_token

DECLARE
    v_token text;
BEGIN
    v_token := encode(gen_random_bytes(16), 'hex');
    -- Store as a temporary intent token (telegram_id = 0 indicates system intent)
    INSERT INTO public.telegram_login_tokens (token_hash, telegram_id, expires_at, metadata)
    VALUES (v_token, 0, now() + interval '15 minutes', jsonb_build_object('user_id', auth.uid(), 'type', 'link_intent'));
    RETURN v_token;
END;


-- Function: protect_payment_status_fn

BEGIN
    IF auth.role() = 'authenticated' THEN
        IF NEW.status IS DISTINCT FROM OLD.status THEN
            RAISE EXCEPTION 'Security Violation: You are not authorized to approve payment statuses.';
        END IF;
        -- Lock financial columns from client-side tampering
        NEW.amount := OLD.amount;
        NEW.plan := OLD.plan;
        NEW.credits_applied := OLD.credits_applied;
        NEW.discount_applied := OLD.discount_applied;
    END IF;
    RETURN NEW;
END;


-- Function: force_message_sender_fn

BEGIN
    IF auth.role() = 'authenticated' THEN
        -- Strictly force the real authenticated user as the sender
        NEW.sender_id := auth.uid();
    END IF;
    RETURN NEW;
END;


-- Function: enforce_pending_on_insert

BEGIN
    IF auth.role() = 'authenticated' THEN
        NEW.status := 'pending';
    END IF;
    RETURN NEW;
END;


-- Function: get_pending_mistake_batch

BEGIN
    RETURN QUERY
    SELECT 
        uqa.id AS attempt_id,
        uqa.question_id,
        COALESCE(uqa.course_code, 'General') AS course_code,
        COALESCE(uqa.topic_tag, 'Core Concept') AS topic_tag,
        COALESCE(uqa.question_snapshot->>'text', '') AS question_text,
        COALESCE(uqa.question_snapshot->>'type', 'multiple_choice') AS question_type,
        COALESCE(uqa.question_snapshot->'options', '[]'::jsonb) AS options,
        COALESCE(uqa.question_snapshot->'correct_answer', 'null'::jsonb) AS correct_answer,
        uqa.user_answer
    FROM public.user_question_attempts uqa
    WHERE uqa.user_id = p_user_id
      AND uqa.is_correct = false
      AND NOT EXISTS (
          SELECT 1 FROM public.user_mistake_flashcards umf
          WHERE umf.user_id = p_user_id 
            AND (umf.source_question_id = uqa.question_id OR umf.front ILIKE '%' || LEFT(uqa.question_snapshot->>'text', 40) || '%')
      )
    ORDER BY uqa.attempted_at DESC
    LIMIT p_limit;
END;


-- Function: get_next_pending_book_section

DECLARE
    v_book RECORD;
    v_target_sec RECORD;
    v_offset INT;
    v_start_resolved INT;
    v_next_resolved INT;
BEGIN
    FOR v_book IN 
        SELECT b.id, b.course_code, b.title, b.toc, COALESCE(b.page_offset, 0) AS page_offset 
        FROM public.books b 
        WHERE b.toc IS NOT NULL AND jsonb_array_length(b.toc) > 0
        ORDER BY b.created_at ASC
    LOOP
        v_offset := v_book.page_offset;
        
        -- Build an ordered sequence of sections with lookahead to find true section boundaries
        FOR v_target_sec IN
            WITH flattened_toc AS (
                SELECT 
                    ch->>'title' AS ch_title,
                    sec->>'title' AS sec_title,
                    sec->>'page' AS raw_page_text,
                    COALESCE(public.safe_cast_int(sec->>'page', 1), 1) AS raw_page,
                    LEAD(sec->>'page') OVER () AS next_raw_page_text,
                    LEAD(sec->>'title') OVER () AS next_sec_title,
                    LEAD(public.safe_cast_int(sec->>'page', 1)) OVER () AS next_raw_page
                FROM jsonb_array_elements(v_book.toc) AS ch,
                LATERAL jsonb_array_elements(
                    CASE 
                        WHEN ch->'children' IS NOT NULL AND jsonb_array_length(ch->'children') > 0 
                        THEN ch->'children' 
                        ELSE jsonb_build_array(ch) 
                    END
                ) AS sec
            )
            SELECT 
                ch_title,
                sec_title,
                raw_page_text,
                raw_page,
                next_raw_page_text,
                next_sec_title,
                next_raw_page
            FROM flattened_toc
        LOOP
            -- Check if this section has already been processed in course_flashcards
            IF NOT EXISTS (
                SELECT 1 FROM public.course_flashcards cf
                WHERE cf.book_id = v_book.id AND cf.section_title = v_target_sec.sec_title
            ) THEN
                book_id := v_book.id;
                course_code := v_book.course_code;
                book_title := v_book.title;
                chapter_title := v_target_sec.ch_title;
                section_title := v_target_sec.sec_title;

                v_start_resolved := COALESCE(
                    public.resolve_toc_book_page(v_book.id, v_target_sec.raw_page_text, v_offset, v_target_sec.sec_title),
                    GREATEST(1, v_target_sec.raw_page + v_offset)
                );
                start_page := GREATEST(1, v_start_resolved);

                IF v_target_sec.next_raw_page_text IS NOT NULL THEN
                    v_next_resolved := COALESCE(
                        public.resolve_toc_book_page(v_book.id, v_target_sec.next_raw_page_text, v_offset, v_target_sec.next_sec_title),
                        GREATEST(1, v_target_sec.next_raw_page + v_offset)
                    );
                ELSE
                    v_next_resolved := NULL;
                END IF;
                
                -- The True Boundary: Reads up to the exact page before the next section begins
                IF v_next_resolved IS NOT NULL AND v_next_resolved > start_page THEN
                    end_page := GREATEST(start_page, v_next_resolved - 1);
                ELSIF v_next_resolved IS NOT NULL THEN
                    -- Next section starts on this exact same page
                    end_page := start_page;
                ELSE
                    -- If final section of the book, allow full span through the chapter end
                    end_page := start_page + 25;
                END IF;

                RETURN NEXT;
                RETURN; -- Terminate immediately to fulfill "one section per ping"
            END IF;
        END LOOP;
    END LOOP;
END;


-- Function: initialize_book_flashcard_jobs

DECLARE
    v_inserted_count INT := 0;
BEGIN
    WITH raw_chapters AS (
        SELECT 
            b.id AS book_id,
            b.course_code,
            b.title AS book_title,
            COALESCE(b.page_offset, 0) AS page_offset,
            ch.elem->>'title' AS chapter_title,
            ch.elem->>'page' AS raw_page_text,
            CASE 
                WHEN (ch.elem->>'page') ~ '^\d+$' THEN (ch.elem->>'page')::int 
                ELSE 1 
            END AS raw_start_page,
            ch.idx AS chapter_order
        FROM public.books b
        CROSS JOIN LATERAL jsonb_array_elements(b.toc) WITH ORDINALITY ch(elem, idx)
        WHERE b.toc IS NOT NULL AND jsonb_typeof(b.toc) = 'array'
    ),
    book_max_pages AS (
        SELECT 
            bp.book_id,
            MAX(bp.page_number) AS max_page
        FROM public.book_pages bp
        GROUP BY bp.book_id
    ),
    resolved_chapters AS (
        SELECT
            rc.book_id,
            rc.course_code,
            rc.book_title,
            rc.chapter_title,
            rc.chapter_order,
            COALESCE(
                public.resolve_toc_book_page(rc.book_id, rc.raw_page_text, rc.page_offset, rc.chapter_title),
                GREATEST(1, rc.raw_start_page + rc.page_offset)
            ) AS resolved_start_page
        FROM raw_chapters rc
    ),
    positioned_chapters AS (
        SELECT 
            rc.book_id,
            rc.course_code,
            rc.book_title,
            rc.chapter_title,
            rc.chapter_title AS section_title,
            rc.resolved_start_page AS start_page,
            LEAD(rc.resolved_start_page) OVER (
                PARTITION BY rc.book_id 
                ORDER BY rc.chapter_order ASC
            ) AS next_chapter_start,
            COALESCE(bmp.max_page, rc.resolved_start_page + 50) AS book_max_page
        FROM resolved_chapters rc
        LEFT JOIN book_max_pages bmp ON bmp.book_id = rc.book_id
    ),
    filtered_real_chapters AS (
        SELECT 
            pc.book_id,
            pc.course_code,
            pc.book_title,
            pc.chapter_title,
            pc.section_title,
            pc.start_page,
            CASE 
                WHEN pc.next_chapter_start IS NOT NULL AND pc.next_chapter_start > pc.start_page
                THEN pc.next_chapter_start - 1
                WHEN pc.next_chapter_start IS NOT NULL AND pc.next_chapter_start <= pc.start_page
                THEN pc.start_page
                ELSE pc.book_max_page
            END AS end_page
        FROM positioned_chapters pc
        WHERE 
            -- STRICT FILTER: Only real chapters or units (kills Preface, Acknowledgments, References)
            pc.chapter_title ~* '^(chapter|unit)[-\s:]'
    )
    INSERT INTO public.book_flashcard_progress (
        book_id,
        course_code,
        book_title,
        chapter_title,
        section_title,
        start_page,
        end_page
    )
    SELECT 
        fc.book_id,
        fc.course_code,
        fc.book_title,
        fc.chapter_title,
        fc.section_title,
        fc.start_page,
        fc.end_page
    FROM filtered_real_chapters fc
    WHERE fc.start_page IS NOT NULL 
      AND fc.end_page IS NOT NULL 
      AND (fc.end_page - fc.start_page + 1) >= 5 -- Guard against 1-page stubs
    ON CONFLICT (book_id, section_title) DO UPDATE
    SET 
        start_page = EXCLUDED.start_page,
        end_page = EXCLUDED.end_page,
        chapter_title = EXCLUDED.chapter_title,
        updated_at = now()
    WHERE book_flashcard_progress.status = 'pending';

    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
    RETURN v_inserted_count;
END;


-- Function: admin_reset_semester_streaks

DECLARE
    v_old_semester int;
BEGIN
    -- Strict security barrier: Only backend service_role can trigger whole-campus streak resets
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Access Denied: Administrative service role authorization required.';
    END IF;

    SELECT COALESCE((value->>'semester')::int, 1) INTO v_old_semester 
    FROM public.system_config 
    WHERE key = 'academic_calendar';
    
    UPDATE public.system_config 
    SET value = jsonb_build_object('semester', v_old_semester + 1) 
    WHERE key = 'academic_calendar';

    UPDATE public.profiles 
    SET current_streak = 0, last_streak_update = NULL;
END;


-- Function: complete_flashcard_job

BEGIN
    UPDATE public.book_flashcard_progress
    SET status = p_status,
        cards_generated = p_cards_count,
        error_message = p_error,
        locked_until = NULL,
        updated_at = now()
    WHERE id = p_job_id;
END;


-- Function: get_book_reader_payload

DECLARE
    v_book record;
    v_pages jsonb;
BEGIN
    SELECT id, title, course_code, toc, page_offset, custom_css, ai_explore_enabled, icon, friendly_name, prefix
    INTO v_book
    FROM public.books
    WHERE id = p_book_id AND is_published = true;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'Book not found or unavailable');
    END IF;

    SELECT coalesce(
        jsonb_agg(
            jsonb_build_object(
                'id', bp.id,
                'page_number', bp.page_number,
                'page_key', bp.page_key,
                'manual_flag', bp.manual_flag,
                'content_json', bp.content_json
            )
            ORDER BY bp.page_number ASC
        ),
        '[]'::jsonb
    )
    INTO v_pages
    FROM public.book_pages bp
    WHERE bp.book_id = p_book_id;

    RETURN jsonb_build_object(
        'book_id', v_book.id,
        'title', v_book.title,
        'course_code', v_book.course_code,
        'icon', v_book.icon,
        'friendly_name', v_book.friendly_name,
        'prefix', v_book.prefix,
        'toc', coalesce(v_book.toc, '[]'::jsonb),
        'page_offset', coalesce(v_book.page_offset, 0),
        'custom_css', v_book.custom_css,
        'ai_explore_enabled', coalesce(v_book.ai_explore_enabled, false),
        'pages', v_pages
    );
END;


-- Function: submit_question_attempt

DECLARE
    v_user_id uuid := auth.uid();
    v_q record;
    v_is_correct boolean := false;
    v_correct_idx int;
    v_selected_idx int := -1;
    v_user_text text;
    v_attempt_id uuid;
    v_options jsonb;
    v_opt_elem jsonb;
    v_idx int;
    v_course_code text;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    -- If no question ID provided (e.g. Miron dynamic scratchpad), log as untracked evaluation
    IF p_question_id IS NULL THEN
        RETURN jsonb_build_object('success', true, 'is_correct', null);
    END IF;

    SELECT id, text, question_type, options, correct_answer, matching_data, explanation
    INTO v_q
    FROM public.questions
    WHERE id = p_question_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Question % not found.', p_question_id;
    END IF;

    v_course_code := UPPER(COALESCE(p_course_code, 'GENERAL'));

    -- 1. Evaluate True / False
    IF LOWER(COALESCE(v_q.question_type, '')) = 'true_false' THEN
        v_user_text := CASE 
            WHEN jsonb_typeof(p_user_answer) = 'string' THEN trim(both '"' from p_user_answer::text)
            WHEN p_user_answer ? 'text' THEN p_user_answer->>'text'
            ELSE p_user_answer::text
        END;
        
        IF v_q.correct_answer::text IN ('true', '"True"', '\"true\"') THEN
            v_is_correct := (v_user_text ILIKE 'true');
        ELSE
            v_is_correct := (v_user_text ILIKE 'false');
        END IF;

    -- 2. Evaluate Multiple Choice / Reading Comprehension
    ELSIF LOWER(COALESCE(v_q.question_type, '')) IN ('multiple_choice', 'reading_comprehension') THEN
        v_correct_idx := CASE 
            WHEN jsonb_typeof(v_q.correct_answer) = 'array' THEN (v_q.correct_answer->>0)::int
            ELSE (v_q.correct_answer::text)::int
        END;

        IF jsonb_typeof(p_user_answer) = 'number' THEN
            v_is_correct := ((p_user_answer::text)::int = v_correct_idx);
        ELSE
            v_user_text := CASE 
                WHEN jsonb_typeof(p_user_answer) = 'string' THEN trim(both '"' from p_user_answer::text)
                WHEN p_user_answer ? 'text' THEN p_user_answer->>'text'
                ELSE p_user_answer::text
            END;

            v_options := COALESCE(v_q.options, '[]'::jsonb);
            v_idx := 0;
            FOR v_opt_elem IN SELECT * FROM jsonb_array_elements(v_options)
            LOOP
                IF (v_opt_elem->>'text' = v_user_text) OR (trim(both '"' from v_opt_elem::text) = v_user_text) THEN
                    v_selected_idx := v_idx;
                    EXIT;
                END IF;
                v_idx := v_idx + 1;
            END LOOP;

            v_is_correct := (v_selected_idx = v_correct_idx);
        END IF;

    -- 3. Evaluate Matching
    ELSIF LOWER(COALESCE(v_q.question_type, '')) = 'matching' THEN
        IF v_q.correct_answer IS NOT NULL AND p_user_answer IS NOT NULL THEN
            v_is_correct := (p_user_answer = v_q.correct_answer);
        END IF;

    -- 4. Evaluate Fill In The Blank
    ELSIF LOWER(COALESCE(v_q.question_type, '')) = 'fill_in_the_blank' THEN
        IF jsonb_typeof(v_q.correct_answer) = 'array' AND jsonb_typeof(p_user_answer) = 'array' THEN
            v_is_correct := true;
            FOR v_idx IN 0 .. (jsonb_array_length(v_q.correct_answer) - 1)
            LOOP
                IF LOWER(TRIM(COALESCE(p_user_answer->>v_idx, ''))) <> LOWER(TRIM(COALESCE(v_q.correct_answer->>v_idx, ''))) THEN
                    v_is_correct := false;
                    EXIT;
                END IF;
            END LOOP;
        END IF;
    ELSE
        -- Workout / Short answer auto-pass to allow self-graded step work
        v_is_correct := true;
    END IF;

    -- Commit attempt record
    INSERT INTO public.user_question_attempts (
        user_id, question_id, course_code, topic_tag,
        source_type, source_id, question_snapshot,
        user_answer, is_correct, attempted_at
    ) VALUES (
        v_user_id, p_question_id, v_course_code, COALESCE(p_topic_tag, 'Core Concept'),
        COALESCE(p_source_type, 'exam'), p_source_id,
        jsonb_build_object(
            'text', v_q.text,
            'options', v_q.options,
            'type', v_q.question_type,
            'correct_answer', v_q.correct_answer
        ),
        p_user_answer, v_is_correct, now()
    ) RETURNING id INTO v_attempt_id;

    -- Provision Mistake Vault card if incorrect
    IF NOT v_is_correct THEN
        INSERT INTO public.user_mistake_flashcards (
            user_id, course_code, source_question_id, front, back, reference_info
        )
        SELECT 
            v_user_id,
            v_course_code,
            p_question_id,
            v_q.text,
            COALESCE(v_q.explanation, 'Review the concept and formulas related to this question.'),
            COALESCE(p_topic_tag, 'Exam Practice')
        WHERE NOT EXISTS (
            SELECT 1 FROM public.user_mistake_flashcards
            WHERE user_id = v_user_id AND source_question_id = p_question_id
        );
    END IF;

    RETURN jsonb_build_object(
        'attempt_id', v_attempt_id,
        'is_correct', v_is_correct,
        'correct_answer', v_q.correct_answer,
        'explanation', v_q.explanation
    );
END;


-- Function: acquire_next_flashcard_job

#variable_conflict use_column
DECLARE
    v_job_id UUID;
BEGIN
    -- Populate top-level chapter jobs into queue
    PERFORM public.initialize_book_flashcard_jobs();

    -- Lock next pending chapter job sequentially
    WITH active_target_book AS (
        SELECT bfp_book.book_id
        FROM public.book_flashcard_progress bfp_book
        WHERE (bfp_book.status = 'pending' OR bfp_book.status = 'failed' OR (bfp_book.status = 'processing' AND bfp_book.locked_until < now()))
        ORDER BY bfp_book.book_title ASC, bfp_book.book_id ASC
        LIMIT 1
    )
    SELECT bfp.id
    INTO v_job_id
    FROM public.book_flashcard_progress bfp
    JOIN active_target_book tb ON bfp.book_id = tb.book_id
    WHERE (bfp.status = 'pending' OR bfp.status = 'failed' OR (bfp.status = 'processing' AND bfp.locked_until < now()))
    ORDER BY bfp.start_page ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    -- Return atomic job with fixed target of 50 flashcards
    IF v_job_id IS NOT NULL THEN
        UPDATE public.book_flashcard_progress
        SET status = 'processing',
            locked_until = now() + INTERVAL '5 minutes',
            updated_at = now()
        WHERE public.book_flashcard_progress.id = v_job_id;

        RETURN QUERY
        SELECT 
            p.id AS job_id,
            p.book_id,
            p.course_code,
            p.book_title,
            p.chapter_title,
            p.section_title,
            p.start_page,
            p.end_page,
            50 AS target_cards
        FROM public.book_flashcard_progress p
        WHERE p.id = v_job_id;
    END IF;
END;


-- Function: acquire_embedding_jobs

DECLARE
    v_now timestamp with time zone := now();
BEGIN
    -- Safeguard: Ensure there is at least one active key not in cooldown
    IF NOT EXISTS (
        SELECT 1 FROM public.api_keys 
        WHERE service = 'gemini' AND is_active = true 
          AND (cooldown_until IS NULL OR cooldown_until::timestamp with time zone < v_now)
    ) THEN
        RAISE EXCEPTION 'No active, non-cooled-down Gemini API keys available in key pool.';
    END IF;

    RETURN QUERY
    WITH 
    -- 1. Sort active keys by least recently used
    active_keys AS (
        SELECT 
            id, 
            ak.api_key,
            row_number() OVER (ORDER BY last_used_at ASC NULLS FIRST) - 1 as seq_id,
            count(*) OVER () as total_keys
        FROM public.api_keys ak
        WHERE service = 'gemini' 
          AND is_active = true 
          AND (cooldown_until IS NULL OR cooldown_until::timestamp with time zone < v_now)
    ),
    -- 2. STAGE 1: Lock a batch of blocks using SKIP LOCKED (No window functions here)
    raw_jobs AS (
        SELECT 
            ep.id,
            ep.page_number,
            ep.block_index
        FROM public.embedding_progress ep
        WHERE ep.book_id = p_book_id
          AND (ep.status = 'pending' OR ep.status = 'failed' OR (ep.status = 'processing' AND ep.locked_until < v_now))
        ORDER BY ep.page_number, ep.block_index
        LIMIT p_batch_size
        FOR UPDATE SKIP LOCKED
    ),
    -- 3. STAGE 2: Safely apply window indexing over the locked rows
    locked_jobs AS (
        SELECT 
            rj.id,
            rj.page_number,
            rj.block_index,
            row_number() OVER (ORDER BY rj.page_number, rj.block_index) - 1 as seq_id
        FROM raw_jobs rj
    ),
    -- 4. Mark the locked blocks as processing in the DB for 5 minutes
    update_jobs AS (
        UPDATE public.embedding_progress ep
        SET status = 'processing',
            locked_until = v_now + interval '5 minutes',
            updated_at = v_now
        FROM raw_jobs rj
        WHERE ep.id = rj.id
    ),
    -- 5. Join jobs and keys using modulo mapping
    mapped_assignments AS (
        SELECT 
            lj.id as job_id,
            lj.page_number,
            lj.block_index,
            ak.api_key,
            ak.id as api_key_id
        FROM locked_jobs lj
        JOIN active_keys ak ON (lj.seq_id % ak.total_keys) = ak.seq_id
    ),
    -- 6. Update last_used_at on the keys to rotate them instantly
    update_keys AS (
        UPDATE public.api_keys ak
        SET last_used_at = v_now
        FROM (SELECT DISTINCT ma.api_key_id FROM mapped_assignments ma) u
        WHERE ak.id = u.api_key_id
    )
    SELECT 
        ma.job_id,
        ma.page_number,
        ma.block_index,
        ma.api_key,
        ma.api_key_id
    FROM mapped_assignments ma;
END;


-- Function: complete_embedding_job

BEGIN
    UPDATE public.embedding_progress
    SET status = 'completed',
        locked_until = NULL,
        error_message = NULL,
        updated_at = now()
    WHERE id = p_job_id;
END;


-- Function: get_profile_completion_status

DECLARE
    v_uid uuid := COALESCE(p_user_id, auth.uid());
    v_p record;
    v_has_pw boolean := false;
    v_is_synth boolean := false;
    v_score int := 0;
    v_next_action jsonb := null;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('score', 0, 'next_action', null);
    END IF;

    SELECT * INTO v_p FROM public.profiles WHERE id = v_uid;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('score', 0, 'next_action', null);
    END IF;

    SELECT 
        COALESCE((encrypted_password IS NOT NULL AND encrypted_password != ''), false),
        (email LIKE '%@linkup.invalid')
    INTO v_has_pw, v_is_synth
    FROM auth.users
    WHERE id = v_uid;

    IF v_p.university_id IS NOT NULL THEN v_score := v_score + 15; END IF;
    IF v_p.department IS NOT NULL AND v_p.department != '' THEN v_score := v_score + 15; END IF;
    IF v_p.program IS NOT NULL AND v_p.program != '' THEN v_score := v_score + 10; END IF;
    IF (v_p.department = 'Freshman' AND v_p.freshman_stream IS NOT NULL AND v_p.target_department IS NOT NULL)
       OR (v_p.department != 'Freshman' AND v_p.year IS NOT NULL AND v_p.year != '') THEN
        v_score := v_score + 10;
    END IF;
    IF v_p.avatar_url IS NOT NULL AND v_p.avatar_url NOT LIKE '%ui-avatars.com%' THEN v_score := v_score + 10; END IF;
    IF v_p.bio IS NOT NULL AND trim(v_p.bio) != '' THEN v_score := v_score + 10; END IF;
    IF v_p.sex IS NOT NULL AND v_p.sex != '' THEN v_score := v_score + 10; END IF;
    IF v_has_pw AND NOT COALESCE(v_is_synth, false) THEN v_score := v_score + 10; END IF;
    IF v_p.registered_with_telegram = true AND v_p.phone IS NOT NULL THEN v_score := v_score + 10; END IF;

    v_score := LEAST(100, v_score);

    IF NOT v_has_pw OR COALESCE(v_is_synth, false) THEN
        v_next_action := jsonb_build_object('type', 'password', 'label', 'Set Password', 'badge', '+10%', 'icon', 'fas fa-key');
    ELSIF NOT (COALESCE(v_p.registered_with_telegram, false) AND v_p.phone IS NOT NULL) THEN
        v_next_action := jsonb_build_object('type', 'telegram', 'label', 'Verify Telegram', 'badge', '+10%', 'icon', 'fab fa-telegram-plane');
    ELSIF v_p.university_id IS NULL THEN
        v_next_action := jsonb_build_object('type', 'editor', 'target', 'university', 'label', 'Select University', 'badge', '+15%', 'icon', 'fas fa-graduation-cap');
    ELSIF v_p.department IS NULL OR v_p.department = '' THEN
        v_next_action := jsonb_build_object('type', 'editor', 'target', 'department', 'label', 'Choose Department', 'badge', '+15%', 'icon', 'fas fa-building-columns');
    ELSIF v_p.program IS NULL OR v_p.program = '' THEN
        v_next_action := jsonb_build_object('type', 'editor', 'target', 'program', 'label', 'Select Program', 'badge', '+10%', 'icon', 'fas fa-clock');
    ELSIF (v_p.department = 'Freshman' AND (v_p.freshman_stream IS NULL OR v_p.target_department IS NULL))
       OR (v_p.department != 'Freshman' AND (v_p.year IS NULL OR v_p.year = '')) THEN
        v_next_action := jsonb_build_object('type', 'editor', 'target', 'academic_sub', 'label', CASE WHEN v_p.department = 'Freshman' THEN 'Select Stream' ELSE 'Select Year' END, 'badge', '+10%', 'icon', 'fas fa-book-bookmark');
    ELSIF v_p.bio IS NULL OR trim(v_p.bio) = '' THEN
        v_next_action := jsonb_build_object('type', 'editor', 'target', 'bio', 'label', 'Write Bio', 'badge', '+10%', 'icon', 'fas fa-pencil');
    ELSIF v_p.avatar_url IS NULL OR v_p.avatar_url LIKE '%ui-avatars.com%' THEN
        v_next_action := jsonb_build_object('type', 'editor', 'target', 'avatar', 'label', 'Add Avatar', 'badge', '+10%', 'icon', 'fas fa-camera');
    ELSIF v_p.sex IS NULL OR v_p.sex = '' THEN
        v_next_action := jsonb_build_object('type', 'editor', 'target', 'sex', 'label', 'Select Gender', 'badge', '+10%', 'icon', 'fas fa-venus-mars');
    END IF;

    RETURN jsonb_build_object(
        'score', v_score,
        'next_action', v_next_action
    );
END;


-- Function: merge_transient_account

BEGIN
    -- Strict security barrier: Only service_role can trigger account merging
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Access Denied: Service role authorization required.';
    END IF;

    IF p_old_user_id IS NULL OR p_new_user_id IS NULL OR p_old_user_id = p_new_user_id THEN
        RETURN;
    END IF;

    -- 1. Transfer Question Attempts
    UPDATE public.user_question_attempts 
    SET user_id = p_new_user_id 
    WHERE user_id = p_old_user_id;

    -- 2. Transfer Course Progress (Handle primary conflicts gracefully)
    INSERT INTO public.user_course_progress (
        user_id, book_id, course_code, current_page, furthest_page,
        chapter_title, section_title, reading_seconds, completion_pct,
        last_read_at, updated_at
    )
    SELECT 
        p_new_user_id, book_id, course_code, current_page, furthest_page,
        chapter_title, section_title, reading_seconds, completion_pct,
        last_read_at, updated_at
    FROM public.user_course_progress
    WHERE user_id = p_old_user_id
    ON CONFLICT (user_id, book_id) DO UPDATE SET
        reading_seconds = user_course_progress.reading_seconds + EXCLUDED.reading_seconds,
        furthest_page = GREATEST(user_course_progress.furthest_page, EXCLUDED.furthest_page),
        completion_pct = GREATEST(user_course_progress.completion_pct, EXCLUDED.completion_pct);

    DELETE FROM public.user_course_progress WHERE user_id = p_old_user_id;

    -- 3. Transfer Daily Telemetry
    INSERT INTO public.user_daily_telemetry (
        user_id, date, total_active_seconds, time_home_seconds,
        time_discover_seconds, time_books_seconds, time_connect_seconds,
        time_exam_seconds, time_miron_seconds, total_interactions, updated_at
    )
    SELECT 
        p_new_user_id, date, total_active_seconds, time_home_seconds,
        time_discover_seconds, time_books_seconds, time_connect_seconds,
        time_exam_seconds, time_miron_seconds, total_interactions, updated_at
    FROM public.user_daily_telemetry
    WHERE user_id = p_old_user_id
    ON CONFLICT (user_id, date) DO UPDATE SET
        total_active_seconds = user_daily_telemetry.total_active_seconds + EXCLUDED.total_active_seconds,
        total_interactions = user_daily_telemetry.total_interactions + EXCLUDED.total_interactions;

    DELETE FROM public.user_daily_telemetry WHERE user_id = p_old_user_id;

    -- 4. Transfer Custom and Mistake Flashcards + SRS Memory Records
    UPDATE public.user_custom_flashcards SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
    UPDATE public.user_mistake_flashcards SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
    
    INSERT INTO public.user_flashcard_srs (
        user_id, card_id, card_type, interval_days, ease_factor,
        repetitions, lapses, state, last_reviewed_at, next_review_at
    )
    SELECT 
        p_new_user_id, card_id, card_type, interval_days, ease_factor,
        repetitions, lapses, state, last_reviewed_at, next_review_at
    FROM public.user_flashcard_srs
    WHERE user_id = p_old_user_id
    ON CONFLICT (user_id, card_id) DO NOTHING;

    DELETE FROM public.user_flashcard_srs WHERE user_id = p_old_user_id;

    -- 5. Transfer Miron AI Threads and Messages
    UPDATE public.miron_threads SET user_id = p_new_user_id WHERE user_id = p_old_user_id;
    UPDATE public.miron_messages SET user_id = p_new_user_id WHERE user_id = p_old_user_id;

    -- 6. Transfer Conversation Memberships
    INSERT INTO public.conversation_members (conversation_id, user_id, role, last_read_at, muted_until)
    SELECT conversation_id, p_new_user_id, role, last_read_at, muted_until
    FROM public.conversation_members
    WHERE user_id = p_old_user_id
    ON CONFLICT (conversation_id, user_id) DO NOTHING;

    DELETE FROM public.conversation_members WHERE user_id = p_old_user_id;

    -- 7. Transfer Poll Votes (Avoid duplicate vote constraint collisions)
    UPDATE public.poll_votes 
    SET user_id = p_new_user_id 
    WHERE user_id = p_old_user_id
      AND NOT EXISTS (
          SELECT 1 FROM public.poll_votes pv2 
          WHERE pv2.message_id = poll_votes.message_id AND pv2.user_id = p_new_user_id
      );
    DELETE FROM public.poll_votes WHERE user_id = p_old_user_id;

    -- 8. Transfer Community Peer Questions
    UPDATE public.peer_questions SET user_id = p_new_user_id WHERE user_id = p_old_user_id;

    -- 9. Transfer Payment Proof Submissions
    UPDATE public.payment_submissions SET user_id = p_new_user_id WHERE user_id = p_old_user_id;

    -- 10. Transfer Notifications
    UPDATE public.notifications SET user_id = p_new_user_id WHERE user_id = p_old_user_id;

    -- 11. Purge transient device seats so they don't lock or desync the permanent account
    DELETE FROM public.user_device_seats WHERE user_id = p_old_user_id;

    -- 12. Consolidate LinkUp Credits Balance
    UPDATE public.profiles
    SET linkoin_balance = COALESCE(linkoin_balance, 0) + (
        SELECT COALESCE(linkoin_balance, 0) FROM public.profiles WHERE id = p_old_user_id
    )
    WHERE id = p_new_user_id;
END;


-- Function: submit_question_attempts_batch

DECLARE
    v_user_id uuid := auth.uid();
    v_item jsonb;
    v_res jsonb;
    v_total int := 0;
    v_correct int := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_attempts IS NULL OR jsonb_typeof(p_attempts) <> 'array' THEN
        RETURN jsonb_build_object('total', 0, 'correct', 0);
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_attempts)
    LOOP
        IF (v_item->>'question_id') IS NOT NULL THEN
            v_res := public.submit_question_attempt(
                p_question_id => (v_item->>'question_id')::uuid,
                p_user_answer => v_item->'user_answer',
                p_source_type => COALESCE(v_item->>'source_type', 'exam'),
                p_source_id   => v_item->>'source_id',
                p_topic_tag   => COALESCE(v_item->>'topic_tag', 'General'),
                p_course_code => COALESCE(v_item->>'course_code', 'GENERAL')
            );

            v_total := v_total + 1;
            IF (v_res->>'is_correct')::boolean IS TRUE THEN
                v_correct := v_correct + 1;
            END IF;
        END IF;
    END LOOP;

    RETURN jsonb_build_object('total', v_total, 'correct', v_correct);
END;


-- Function: register_referral

DECLARE
    v_referrer_id UUID;
    v_is_verified BOOLEAN;
    v_key TEXT;
BEGIN
    SELECT id INTO v_referrer_id FROM public.profiles WHERE username = referrer_username LIMIT 1;
    
    IF v_referrer_id IS NOT NULL AND v_referrer_id != auth.uid() THEN
        -- Check if the newly joined student is ALREADY verified via Telegram
        SELECT COALESCE(registered_with_telegram, false) INTO v_is_verified
        FROM public.profiles
        WHERE id = auth.uid();

        IF v_is_verified THEN
            -- Directly complete the referral and award the +30 credits immediately!
            INSERT INTO public.referrals (referrer_id, referee_id, status)
            VALUES (v_referrer_id, auth.uid(), 'completed')
            ON CONFLICT (referee_id) DO NOTHING;

            v_key := 'ref_bonus_referrer_' || auth.uid()::text;
            INSERT INTO public.linkoin_transactions (user_id, amount, transaction_type, description, idempotency_key)
            VALUES (v_referrer_id, 30, 'reward', 'Squad Network Invite Bonus', v_key)
            ON CONFLICT (idempotency_key) DO NOTHING;
        ELSE
            -- Normal flow: wait for them to verify Telegram later
            INSERT INTO public.referrals (referrer_id, referee_id, status)
            VALUES (v_referrer_id, auth.uid(), 'pending')
            ON CONFLICT (referee_id) DO NOTHING;
        END IF;
    END IF;
END;


-- Function: record_flashcard_reviews_batch

DECLARE
    v_user_id UUID := auth.uid();
    v_review jsonb;
    v_card_id UUID;
    v_card_type TEXT;
    v_difficulty TEXT;
    v_curr_interval NUMERIC;
    v_curr_factor NUMERIC;
    v_curr_reps INT;
    v_curr_lapses INT;
    v_curr_state TEXT;
    v_new_interval NUMERIC;
    v_new_factor NUMERIC;
    v_new_reps INT;
    v_new_lapses INT;
    v_new_state TEXT;
    v_fuzz NUMERIC;
    v_count INT := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    FOR v_review IN SELECT * FROM jsonb_array_elements(p_reviews)
    LOOP
        v_card_id := (v_review->>'card_id')::UUID;
        v_card_type := COALESCE(v_review->>'card_type', 'course');
        v_difficulty := LOWER(COALESCE(v_review->>'difficulty', 'good'));

        -- Fetch existing SRS memory state
        SELECT interval_days, ease_factor, repetitions, lapses, state
        INTO v_curr_interval, v_curr_factor, v_curr_reps, v_curr_lapses, v_curr_state
        FROM public.user_flashcard_srs
        WHERE user_id = v_user_id AND card_id = v_card_id;

        IF NOT FOUND THEN
            v_curr_interval := 0;
            v_curr_factor := 2.5;
            v_curr_reps := 0;
            v_curr_lapses := 0;
            v_curr_state := 'learning';
        END IF;

        -- 3-Button Full SM-2 Transition Matrix
        IF v_difficulty = 'hard' THEN
            -- Failure / Lapse
            v_new_reps := 0;
            v_new_lapses := v_curr_lapses + 1;
            v_new_factor := GREATEST(1.3, v_curr_factor - 0.20);
            v_new_interval := 1.0; -- Drops back to day-1 review
            v_new_state := 'learning';
        ELSIF v_difficulty = 'good' THEN
            -- Standard Recall Pass
            v_new_reps := v_curr_reps + 1;
            v_new_lapses := v_curr_lapses;
            v_new_factor := v_curr_factor;
            
            IF v_curr_state = 'learning' OR v_curr_reps = 0 THEN
                v_new_interval := 1.0;
                v_new_state := 'review';
            ELSIF v_curr_reps = 1 THEN
                v_new_interval := 3.0;
                v_new_state := 'review';
            ELSE
                v_new_interval := v_curr_interval * v_curr_factor;
                v_new_state := 'review';
            END IF;
        ELSIF v_difficulty = 'easy' THEN
            -- Fast-Track Mastery
            v_new_reps := v_curr_reps + 1;
            v_new_lapses := v_curr_lapses;
            v_new_factor := v_curr_factor + 0.15;
            v_new_state := 'review';

            IF v_curr_state = 'learning' OR v_curr_reps = 0 THEN
                v_new_interval := 4.0;
            ELSIF v_curr_reps = 1 THEN
                v_new_interval := 7.0;
            ELSE
                v_new_interval := v_curr_interval * v_curr_factor * 1.30;
            END IF;
        END IF;

        -- Anti-Clumping Interval Fuzz (Jitter +/- 6% for intervals >= 3 days)
        IF v_new_interval >= 3.0 THEN
            v_fuzz := 1.0 + (random() * 0.12 - 0.06);
            v_new_interval := v_new_interval * v_fuzz;
        END IF;

        -- Clamp max interval to 5 years (1825 days)
        v_new_interval := LEAST(1825.0, v_new_interval);

        -- Atomic Upsert
        INSERT INTO public.user_flashcard_srs (
            user_id, card_id, card_type, interval_days, ease_factor,
            repetitions, lapses, state, last_reviewed_at, next_review_at
        ) VALUES (
            v_user_id, v_card_id, v_card_type, v_new_interval, v_new_factor,
            v_new_reps, v_new_lapses, v_new_state, NOW(),
            NOW() + (v_new_interval || ' days')::interval
        )
        ON CONFLICT (user_id, card_id) DO UPDATE SET
            interval_days = EXCLUDED.interval_days,
            ease_factor = EXCLUDED.ease_factor,
            repetitions = EXCLUDED.repetitions,
            lapses = EXCLUDED.lapses,
            state = EXCLUDED.state,
            last_reviewed_at = EXCLUDED.last_reviewed_at,
            next_review_at = EXCLUDED.next_review_at;

        v_count := v_count + 1;
    END LOOP;

    RETURN jsonb_build_object('success', true, 'flushed', v_count);
END;


-- Function: save_miron_flashcards

DECLARE
    v_user_id UUID := auth.uid();
    v_card jsonb;
    v_id UUID;
    v_front TEXT;
    v_back TEXT;
    v_course_code TEXT;
    v_chapter_title TEXT;
    v_ref TEXT;
    v_is_mistake BOOLEAN;
    v_result jsonb := '[]'::jsonb;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    FOR v_card IN SELECT * FROM jsonb_array_elements(p_cards)
    LOOP
        v_front := v_card->>'front';
        v_back := v_card->>'back';
        v_course_code := UPPER(COALESCE(v_card->>'course_code', 'GENERAL'));
        v_chapter_title := COALESCE(v_card->>'topic', v_card->>'chapter_title', 'Miron Synthesis');
        v_ref := COALESCE(v_card->>'ref', 'Miron AI • Dialogue');
        v_is_mistake := COALESCE((v_card->>'is_mistake')::boolean, false);

        INSERT INTO public.user_custom_flashcards (
            user_id, course_code, chapter_title, front, back, ref, is_mistake
        ) VALUES (
            v_user_id, v_course_code, v_chapter_title, v_front, v_back, v_ref, v_is_mistake
        ) RETURNING id INTO v_id;

        -- Seed initial SRS memory record (0-day initial step)
        INSERT INTO public.user_flashcard_srs (
            user_id, card_id, card_type, interval_days, ease_factor,
            repetitions, lapses, state, last_reviewed_at, next_review_at
        ) VALUES (
            v_user_id, v_id, 'custom', 0, 2.5, 0, 0, 'learning', NOW(), NOW()
        ) ON CONFLICT (user_id, card_id) DO NOTHING;

        v_result := v_result || jsonb_build_object(
            'id', v_id,
            'front', v_front,
            'back', v_back,
            'course_code', v_course_code,
            'topic', v_chapter_title,
            'ref', v_ref,
            'is_mistake', v_is_mistake
        );
    END LOOP;

    RETURN v_result;
END;


-- Function: get_student_upcoming_deadlines

DECLARE
    v_user_id uuid := auth.uid();
    v_tg_id bigint;
    v_class_id uuid;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN;
    END IF;

    SELECT telegram_id, class_id 
    INTO v_tg_id, v_class_id
    FROM public.profiles
    WHERE profiles.id = v_user_id;

    RETURN QUERY
    SELECT DISTINCT
        e.id,
        e.channel_id,
        e.title,
        e.description,
        e.event_type,
        e.event_date,
        COALESCE(c.channel_title, c.channel_handle, 'Class Notice') AS channel_name
    FROM public.extracted_events e
    JOIN public.campus_channels c ON e.channel_id = c.id
    WHERE e.is_active = true
      AND e.event_date > now()
      AND (
          (v_tg_id IS NOT NULL AND c.members_data @> jsonb_build_array(jsonb_build_object('user_id', v_tg_id)))
          OR (v_class_id IS NOT NULL AND (e.channel_id = v_class_id OR c.id = v_class_id))
      )
    ORDER BY e.event_date ASC
    LIMIT 10;
END;


-- Function: safe_cast_int

    SELECT CASE 
        WHEN val IS NOT NULL AND val ~ '^\s*[0-9]+\s*$' THEN val::int 
        ELSE default_val 
    END;


-- Function: get_table_counts

DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT t.table_name
        FROM information_schema.tables t
        WHERE t.table_schema = 'public'
          AND t.table_name IN (
            'amharic_dictionary_final',
            'purified_amharic_dictionary',
            'flat_source_metadata',
            'union_refined_dictionary',
            'processed_words',
            'candidate_words',
            'candidate_words_imp6',
            'tele_analysis',
            'verse_analysis',
            'lonely_roots_inspection'
          )
    LOOP
        EXECUTE format(
            'SELECT %L, count(*) FROM public.%I',
            r.table_name, r.table_name
        )
        INTO table_name, row_count;

        RETURN NEXT;
    END LOOP;
END;


-- Function: get_student_academic_pacing

DECLARE
    v_user_id UUID := COALESCE(p_user_id, auth.uid());
    v_dept TEXT;
    v_stream TEXT;
    v_year TEXT;
    v_courses jsonb := '[]'::jsonb;
    v_book RECORD;
    v_user_page INT;
    v_first_page INT;
    v_first_title TEXT;
    v_current_title TEXT;
    v_chapter_start_page INT;
    v_reading_seconds INT;
    v_total_pages INT;
    v_status TEXT;
    v_priority BOOLEAN;
    v_msg TEXT;
    v_threshold_seconds INT := 300; -- 5 Minutes of cumulative reading required
    v_max_plausible_pages INT;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('courses', '[]'::jsonb);
    END IF;

    -- Fetch user's academic classification
    SELECT department, freshman_stream, year
    INTO v_dept, v_stream, v_year
    FROM public.profiles
    WHERE id = v_user_id;

    -- Iterate active curriculum books
    FOR v_book IN 
        SELECT 
            b.id, 
            b.title, 
            b.course_code, 
            b.toc, 
            COALESCE(b.page_offset, 0) AS page_offset
        FROM public.books b
        WHERE b.course_code IS NOT NULL
        ORDER BY b.title ASC
    LOOP
        -- 1. Identify baseline Chapter 1 / Section 1 from TOC
        v_first_page := 1;
        v_first_title := 'Chapter 1';

        IF v_book.toc IS NOT NULL AND jsonb_typeof(v_book.toc) = 'array' AND jsonb_array_length(v_book.toc) > 0 THEN
            SELECT 
                COALESCE(
                    public.resolve_toc_book_page(v_book.id, elem->>'page', v_book.page_offset, elem->>'title'),
                    GREATEST(1, COALESCE(public.safe_cast_int(elem->>'page', 1), 1) + v_book.page_offset)
                ),
                COALESCE(elem->>'title', 'Chapter 1')
            INTO v_first_page, v_first_title
            FROM jsonb_array_elements(v_book.toc) elem
            WHERE (elem->>'page') ~ '^[0-9]+$'
            ORDER BY COALESCE(public.safe_cast_int(elem->>'page', 1), 1) ASC
            LIMIT 1;
        END IF;

        v_first_page := COALESCE(v_first_page, 1);
        v_first_title := COALESCE(v_first_title, 'Chapter 1');

        -- 2. Query legitimate user progress
        SELECT 
            current_page,
            COALESCE(reading_seconds, 0),
            COALESCE(section_title, chapter_title, v_first_title)
        INTO v_user_page, v_reading_seconds, v_current_title
        FROM public.user_course_progress
        WHERE user_id = v_user_id 
          AND book_id = v_book.id;

        -- Check engagement threshold
        IF v_user_page IS NULL OR v_reading_seconds < v_threshold_seconds THEN
            -- Fresh learner: default strictly to Chapter 1
            v_user_page := v_first_page;
            v_current_title := v_first_title;
            v_status := 'not_started';
            v_priority := false;
            v_msg := 'Start with ' || v_first_title || '.';
        ELSE
            -- 3. Scrubber Sanity Check (Allow generous reading speed of 8 seconds per page minimum)
            v_max_plausible_pages := GREATEST(10, v_reading_seconds / 8);
            IF (v_user_page - v_first_page) > v_max_plausible_pages THEN
                -- Scrubber detected: clamp to furthest plausible progress
                v_user_page := v_first_page + (v_reading_seconds / 25);
            END IF;

            -- 4. Map user page to active TOC Chapter Anchor
            v_chapter_start_page := v_first_page;
            IF v_book.toc IS NOT NULL AND jsonb_typeof(v_book.toc) = 'array' AND jsonb_array_length(v_book.toc) > 0 THEN
                SELECT 
                    ch.title,
                    ch.resolved_page
                INTO v_current_title, v_chapter_start_page
                FROM (
                    SELECT 
                        COALESCE(elem->>'title', v_first_title) AS title,
                        COALESCE(
                            public.resolve_toc_book_page(v_book.id, elem->>'page', v_book.page_offset, elem->>'title'),
                            GREATEST(1, COALESCE(public.safe_cast_int(elem->>'page', 1), 1) + v_book.page_offset)
                        ) AS resolved_page
                    FROM jsonb_array_elements(v_book.toc) elem
                    WHERE (elem->>'page') ~ '^[0-9]+$'
                ) ch
                WHERE ch.resolved_page <= v_user_page
                ORDER BY ch.resolved_page DESC
                LIMIT 1;
            END IF;

            v_current_title := COALESCE(v_current_title, v_first_title);
            v_chapter_start_page := COALESCE(v_chapter_start_page, v_first_page);

            -- 5. Completion evaluation
            SELECT COALESCE(MAX(page_number), 99999)
            INTO v_total_pages
            FROM public.book_pages
            WHERE book_id = v_book.id;

            IF v_user_page >= v_total_pages THEN
                v_status := 'completed';
                v_priority := false;
                v_msg := 'Course book completed. Practice in Exam Pavilion.';
            ELSE
                v_status := 'in_progress';
                v_priority := false;
                v_msg := 'Continue reading ' || v_current_title || ' (page ' || v_user_page || ').';
            END IF;
        END IF;

        -- 6. Construct pacing payload
        v_courses := v_courses || jsonb_build_object(
            'book_id', v_book.id,
            'book_title', v_book.title,
            'course_code', v_book.course_code,
            'status', v_status,
            'expected_chapter_index', 1,
            'expected_chapter_page', v_first_page,
            'user_current_page', v_user_page,
            'is_priority', v_priority,
            'recommendation_msg', v_msg
        );
    END LOOP;

    RETURN jsonb_build_object('courses', v_courses);
END;


-- Function: get_pending_questions_for_mapping

BEGIN
    RETURN QUERY
    SELECT q.id, q.text, q.question_type, q.options, q.matching_data
    FROM questions q
    JOIN sections s ON q.section_id = s.id
    JOIN exams e ON s.exam_id = e.id
    WHERE e.course_id = p_course_id
      AND NOT EXISTS (
          SELECT 1 
          FROM question_book_mappings qbm 
          WHERE qbm.question_id = q.id 
            AND qbm.book_id = p_book_id 
            AND qbm.status IN ('completed', 'processing')
      )
    ORDER BY q.created_at ASC
    LIMIT p_limit;
END;


-- Function: fail_embedding_job

BEGIN
    UPDATE public.embedding_progress
    SET status = 'failed',
        locked_until = NULL,
        error_message = p_error,
        updated_at = now()
    WHERE id = p_job_id;
END;


-- Function: find_user_by_any_identity

BEGIN
    RETURN QUERY
    SELECT p.id, p.full_name, p.username, p.avatar_url
    FROM public.profiles p
    WHERE p.id != req_user_id 
    AND p.username ILIKE (search_term || '%')
    LIMIT 5;
END;


-- Function: initialize_book_embedding_jobs

DECLARE
    v_inserted_rows integer := 0;
BEGIN
    -- 1. Clear out any stale records for this book to start fresh
    DELETE FROM public.embedding_progress WHERE book_id = p_book_id;

    -- 2. Extract array blocks natively using WITH ORDINALITY
    INSERT INTO public.embedding_progress (book_id, page_number, block_index, status)
    SELECT 
        p_book_id,
        bp.page_number,
        arr.idx - 1 as block_index, -- Convert 1-based ordinality index to 0-based block index
        'pending'::text
    FROM 
        public.book_pages bp
    CROSS JOIN LATERAL 
        jsonb_array_elements(bp.content_json) WITH ORDINALITY arr(elem, idx)
    WHERE 
        bp.book_id = p_book_id
        AND jsonb_typeof(bp.content_json) = 'array'; -- Safe-guard: ignore malformed columns

    GET DIAGNOSTICS v_inserted_rows = ROW_COUNT;
    RETURN v_inserted_rows;
END;


-- Function: squad_kick_member

DECLARE
    executor_role text;
    target_role text;
BEGIN
    -- 1. Get Executor Role
    SELECT role INTO executor_role FROM public.conversation_members 
    WHERE conversation_id = req_conv_id AND user_id = auth.uid();

    IF executor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'Access Denied: Administrative privileges required.';
    END IF;

    -- 2. Get Target Role
    SELECT role INTO target_role FROM public.conversation_members 
    WHERE conversation_id = req_conv_id AND user_id = req_target_id;

    -- 3. Enforce Hierarchy
    IF target_role = 'owner' THEN
        RAISE EXCEPTION 'Mutiny Prevented: You cannot kick the group owner.';
    END IF;
    IF target_role = 'admin' AND executor_role != 'owner' THEN
        RAISE EXCEPTION 'Hierarchy Violation: Only the owner can kick an admin.';
    END IF;

    DELETE FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = req_target_id;
END;


-- Function: handle_new_user

DECLARE
    v_phone text;
BEGIN
    v_phone := COALESCE(new.phone, new.raw_user_meta_data->>'phone');
    IF v_phone IS NOT NULL THEN
        v_phone := replace(v_phone, ' ', '');
        IF v_phone LIKE '0%' THEN
            v_phone := '+251' || substring(v_phone from 2);
        ELSIF v_phone NOT LIKE '+%' THEN
            v_phone := '+' || v_phone;
        END IF;
    END IF;

    INSERT INTO public.profiles (
        id, 
        full_name, 
        avatar_url, 
        username,
        telegram_id,
        telegram_username,
        registered_with_telegram,
        phone,
        level, 
        linkoin_balance
    )
    VALUES (
        new.id,
        COALESCE(new.raw_user_meta_data->>'full_name', 'New Student'),
        new.raw_user_meta_data->>'avatar_url',
        COALESCE(new.raw_user_meta_data->>'username', null),
        NULL,
        NULL,
        false,
        v_phone,
        'Division V', -- Default entry tier
        100
    );
    RETURN new;
END;


-- Function: is_member_of

BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = conv_id AND user_id = auth.uid()
  );
END;


-- Function: update_conv_last_message

BEGIN
  UPDATE public.conversations 
  SET last_message_at = NEW.created_at 
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;


-- Function: get_course_flashcard_chapters

DECLARE
    v_chapters jsonb;
BEGIN
    -- Try book_flashcard_progress (official structured pipeline)
    WITH ordered_chapters AS (
        SELECT 
            bfp.chapter_title AS ch_title,
            (row_number() OVER (ORDER BY MIN(bfp.start_page) ASC) - 1)::int AS ch_idx,
            count(*) OVER ()::int AS total_ch
        FROM public.book_flashcard_progress bfp
        WHERE bfp.course_code = p_course_code AND bfp.cards_generated > 0
        GROUP BY bfp.chapter_title
    )
    SELECT jsonb_agg(
        jsonb_build_object(
            'title', ch_title,
            'is_pro_gated', (ch_idx >= (total_ch - LEAST(total_ch - 1, CEIL(total_ch * 0.7)::int)))
        ) ORDER BY ch_idx ASC
    )
    INTO v_chapters
    FROM ordered_chapters;

    -- Fallback directly to course_flashcards table if progress records are missing
    IF v_chapters IS NULL OR jsonb_array_length(v_chapters) = 0 THEN
        WITH ordered_raw AS (
            SELECT 
                cf.chapter_title AS ch_title,
                (row_number() OVER (ORDER BY MIN(cf.ref_page) ASC) - 1)::int AS ch_idx,
                count(*) OVER ()::int AS total_ch
            FROM public.course_flashcards cf
            WHERE cf.course_code = p_course_code
            GROUP BY cf.chapter_title
        )
        SELECT jsonb_agg(
            jsonb_build_object(
                'title', ch_title,
                'is_pro_gated', (ch_idx >= (total_ch - LEAST(total_ch - 1, CEIL(total_ch * 0.7)::int)))
            ) ORDER BY ch_idx ASC
        )
        INTO v_chapters
        FROM ordered_raw;
    END IF;

    RETURN COALESCE(v_chapters, '[]'::jsonb);
END;


-- Function: check_self_reply

DECLARE
    target_sender_id uuid;
BEGIN
    -- If there's no reply, just allow it
    IF NEW.reply_to_id IS NULL THEN
        RETURN NEW;
    END IF;

    -- Look up the sender of the original message
    SELECT sender_id INTO target_sender_id FROM public.messages WHERE id = NEW.reply_to_id;

    -- Compare
    IF target_sender_id = NEW.sender_id THEN
        RAISE EXCEPTION 'You cannot reply to your own messages. That is just sad.';
    END IF;

    RETURN NEW;
END;


-- Function: check_username_available

BEGIN
  RETURN NOT EXISTS (SELECT 1 FROM public.profiles WHERE username = req_username);
END;


-- Function: check_email_provider

DECLARE
    found_provider TEXT;
BEGIN
    -- Look into the private auth.users table safely
    SELECT (raw_app_meta_data->>'provider') INTO found_provider
    FROM auth.users
    WHERE email = req_email
    LIMIT 1;

    IF found_provider IS NOT NULL THEN
        RETURN QUERY SELECT TRUE, found_provider;
    ELSE
        RETURN QUERY SELECT FALSE, NULL::TEXT;
    END IF;
END;


-- Function: get_srs_session_queue

DECLARE
    v_user_id UUID := auth.uid();
    v_is_pro BOOLEAN := false;
    v_pro_expires_at TIMESTAMPTZ;
    v_is_chapter_gated BOOLEAN := false;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Check User Pro / Gold Status
    SELECT COALESCE(profiles.is_pro, false), profiles.pro_expires_at
    INTO v_is_pro, v_pro_expires_at
    FROM public.profiles
    WHERE profiles.id = v_user_id;

    IF v_is_pro AND (v_pro_expires_at IS NULL OR v_pro_expires_at > NOW()) THEN
        v_is_pro := true;
    ELSE
        v_is_pro := false;
    END IF;

    IF p_is_vault OR p_course_code = 'VAULT' THEN
        RETURN QUERY
        SELECT 
            card.id, card.front, card.back, card.ref, card.chapter_title, card.is_mistake,
            card.due_status, card.interval_days, card.ease_factor, card.repetitions
        FROM (
            SELECT 
                umf.id, umf.front, umf.back, COALESCE(umf.reference_info, 'Exam Mistake Review') as ref,
                COALESCE(umf.course_code, 'Mistake Vault') as chapter_title, true as is_mistake,
                CASE WHEN srs.card_id IS NULL THEN 'new' WHEN srs.next_review_at <= NOW() THEN 'overdue' ELSE 'future' END as due_status,
                COALESCE(srs.interval_days, 0) as interval_days, COALESCE(srs.ease_factor, 2.5) as ease_factor,
                COALESCE(srs.repetitions, 0) as repetitions, COALESCE(srs.next_review_at, umf.created_at) as sort_date,
                CASE WHEN srs.next_review_at <= NOW() THEN 1 WHEN srs.card_id IS NULL THEN 2 ELSE 3 END as priority_bucket
            FROM public.user_mistake_flashcards umf
            LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = umf.id AND srs.user_id = v_user_id
            WHERE umf.user_id = v_user_id

            UNION ALL

            SELECT 
                ucf.id, ucf.front, ucf.back, COALESCE(ucf.ref, 'Miron AI • Mistake Review') as ref,
                COALESCE(ucf.course_code, 'Mistake Vault') as chapter_title, true as is_mistake,
                CASE WHEN srs.card_id IS NULL THEN 'new' WHEN srs.next_review_at <= NOW() THEN 'overdue' ELSE 'future' END as due_status,
                COALESCE(srs.interval_days, 0) as interval_days, COALESCE(srs.ease_factor, 2.5) as ease_factor,
                COALESCE(srs.repetitions, 0) as repetitions, COALESCE(srs.next_review_at, ucf.created_at) as sort_date,
                CASE WHEN srs.next_review_at <= NOW() THEN 1 WHEN srs.card_id IS NULL THEN 2 ELSE 3 END as priority_bucket
            FROM public.user_custom_flashcards ucf
            LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = ucf.id AND srs.user_id = v_user_id
            WHERE ucf.user_id = v_user_id AND ucf.is_mistake = true
        ) card
        ORDER BY card.priority_bucket ASC, card.sort_date ASC
        LIMIT p_limit;
    ELSE
        -- 70% Course Deck Chapter Paywall Enforcement
        IF NOT v_is_pro AND p_chapter_title IS NOT NULL THEN
            WITH ordered_chapters AS (
                SELECT 
                    bfp.chapter_title AS ch_title,
                    ROW_NUMBER() OVER (ORDER BY MIN(bfp.start_page) ASC) - 1 AS ch_idx,
                    COUNT(*) OVER () AS total_ch
                FROM public.book_flashcard_progress bfp
                WHERE bfp.course_code = p_course_code AND bfp.cards_generated > 0
                GROUP BY bfp.chapter_title
            )
            SELECT (oc.ch_idx >= (oc.total_ch - LEAST(oc.total_ch - 1, CEIL(oc.total_ch * 0.7)::int)))
            INTO v_is_chapter_gated
            FROM ordered_chapters oc
            WHERE oc.ch_title = p_chapter_title;

            IF COALESCE(v_is_chapter_gated, false) = true THEN
                RAISE EXCEPTION 'PRO_REQUIRED';
            END IF;
        END IF;

        RETURN QUERY
        SELECT 
            card.id, card.front, card.back, card.ref, card.chapter_title, card.is_mistake,
            card.due_status, card.interval_days, card.ease_factor, card.repetitions
        FROM (
            SELECT 
                cf.id, cf.front, cf.back,
                CASE WHEN cf.ref_page IS NOT NULL THEN 'Page ' || cf.ref_page ELSE COALESCE(cf.section_title, 'Textbook Section') END as ref,
                COALESCE(cf.chapter_title, cf.course_code) as chapter_title, false as is_mistake,
                CASE WHEN srs.card_id IS NULL THEN 'new' WHEN srs.next_review_at <= NOW() THEN 'overdue' ELSE 'future' END as due_status,
                COALESCE(srs.interval_days, 0) as interval_days, COALESCE(srs.ease_factor, 2.5) as ease_factor,
                COALESCE(srs.repetitions, 0) as repetitions, COALESCE(srs.next_review_at, '9999-12-31'::timestamptz) as sort_date,
                CASE WHEN srs.next_review_at <= NOW() THEN 1 WHEN srs.card_id IS NULL THEN 2 ELSE 3 END as priority_bucket,
                cf.ref_page as page_num
            FROM public.course_flashcards cf
            LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = cf.id AND srs.user_id = v_user_id
            WHERE cf.course_code = p_course_code
              AND (p_chapter_title IS NULL OR cf.chapter_title = p_chapter_title)

            UNION ALL

            SELECT 
                ucf.id, ucf.front, ucf.back, COALESCE(ucf.ref, 'Miron AI • Synthesis') as ref,
                COALESCE(ucf.chapter_title, ucf.course_code) as chapter_title, false as is_mistake,
                CASE WHEN srs.card_id IS NULL THEN 'new' WHEN srs.next_review_at <= NOW() THEN 'overdue' ELSE 'future' END as due_status,
                COALESCE(srs.interval_days, 0) as interval_days, COALESCE(srs.ease_factor, 2.5) as ease_factor,
                COALESCE(srs.repetitions, 0) as repetitions, COALESCE(srs.next_review_at, '9999-12-31'::timestamptz) as sort_date,
                CASE WHEN srs.next_review_at <= NOW() THEN 1 WHEN srs.card_id IS NULL THEN 2 ELSE 3 END as priority_bucket,
                99999 as page_num
            FROM public.user_custom_flashcards ucf
            LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = ucf.id AND srs.user_id = v_user_id
            WHERE ucf.user_id = v_user_id 
              AND ucf.course_code = p_course_code
              AND (p_chapter_title IS NULL OR ucf.chapter_title = p_chapter_title)
        ) card
        ORDER BY card.priority_bucket ASC, card.sort_date ASC, card.page_num ASC NULLS LAST
        LIMIT p_limit;
    END IF;
END;


-- Function: atomic_unpin_question

BEGIN
    -- If a question is being pinned, unpin all others in this specific live session
    IF NEW.is_pinned = true THEN
        UPDATE public.live_stage_questions
        SET is_pinned = false
        WHERE conversation_id = NEW.conversation_id 
          AND id != NEW.id 
          AND is_pinned = true;
    END IF;
    RETURN NEW;
END;


-- Function: heartbeat_live_session

DECLARE
    v_role text;
    v_metadata jsonb;
BEGIN
    -- Verify the requester's rank in the conversation
    SELECT role INTO v_role 
    FROM public.conversation_members 
    WHERE conversation_id = conv_id AND user_id = req_host_id;

    IF v_role IS NULL OR v_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'Access Denied: Only group owners or admins are authorized to host live sessions.';
    END IF;

    -- Fetch current metadata
    SELECT metadata INTO v_metadata FROM public.conversations WHERE id = conv_id;

    -- Initialize live_started_at with the current timestamp ONLY on fresh session starts
    IF NOT (v_metadata ? 'live_started_at') THEN
        v_metadata := jsonb_set(COALESCE(v_metadata, '{}'::jsonb), '{live_started_at}', to_jsonb(now()));
    END IF;

    -- Apply standard live status & heartbeat updates
    v_metadata := jsonb_set(
        jsonb_set(
            jsonb_set(v_metadata, '{is_live}', 'true'::jsonb),
            '{live_host_id}', to_jsonb(req_host_id::text)
        ),
        '{live_status}', '"active"'::jsonb
    );
    
    v_metadata := jsonb_set(v_metadata, '{live_heartbeat}', to_jsonb(now()));

    UPDATE public.conversations 
    SET metadata = v_metadata
    WHERE id = conv_id AND (
        (metadata->>'live_host_id' IS NULL) OR 
        (metadata->>'live_host_id' = req_host_id::text)
    );
END;


-- Function: force_peer_question_defaults_fn

BEGIN
    IF auth.role() = 'authenticated' THEN
        -- Force identity alignment
        NEW.user_id := auth.uid();
    END IF;
    RETURN NEW;
END;


-- Function: unpin_on_message_delete_fn

BEGIN
    UPDATE public.conversations
    SET metadata = metadata - 'pinned_message'
    WHERE id = OLD.conversation_id
      AND metadata->'pinned_message'->>'id' = OLD.id::text;
    RETURN OLD;
END;


-- Function: protect_member_roles

BEGIN
    -- Only apply restrictions to API calls made by users (not server-side scripts)
    IF auth.role() = 'authenticated' THEN
        -- Check if either the role or the mute status is being modified
        IF NEW.role IS DISTINCT FROM OLD.role OR NEW.muted_until IS DISTINCT FROM OLD.muted_until THEN
            -- Only allow the modification if the user performing the action is an admin/owner
            IF NOT EXISTS (
                SELECT 1 FROM public.conversation_members 
                WHERE conversation_id = NEW.conversation_id 
                  AND user_id = auth.uid() 
                  AND role IN ('owner', 'admin')
            ) THEN
                RAISE EXCEPTION 'Security Violation: You do not have permission to alter roles or mute durations.';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;


-- Function: get_or_create_notes

DECLARE
    conv_id uuid;
BEGIN
    IF req_user_id != auth.uid() THEN
        RAISE EXCEPTION 'Access Denied: You cannot create notes for another user.';
    END IF;

    SELECT c.id INTO conv_id
    FROM public.conversations c
    JOIN public.conversation_members cm ON c.id = cm.conversation_id
    WHERE c.type = 'notes' AND cm.user_id = req_user_id
    LIMIT 1;

    IF conv_id IS NULL THEN
        INSERT INTO public.conversations (type, title, owner_id) VALUES ('notes', 'My Notes', req_user_id) RETURNING id INTO conv_id;
        INSERT INTO public.conversation_members (conversation_id, user_id, role) VALUES (conv_id, req_user_id, 'admin');
    END IF;

    RETURN conv_id;
END;


-- Function: sync_squad_privacy_slug

DECLARE
    base_slug text;
    candidate_slug text;
    counter integer := 1;
BEGIN
    -- If switched to private: Vaporize the slug
    IF NEW.metadata->>'privacy' = 'private' THEN
        NEW.metadata := NEW.metadata - 'slug';
        
    -- If switched to public: Generate a fresh secure slug
    ELSIF (NEW.metadata->>'privacy' = 'public' OR NEW.metadata->>'privacy' IS NULL) AND NOT (NEW.metadata ? 'slug') THEN
        base_slug := regexp_replace(lower(NEW.title), '[^a-z0-9]', '', 'g');
        IF base_slug = '' THEN base_slug := 'squad'; END IF;
        candidate_slug := base_slug;

        WHILE EXISTS (SELECT 1 FROM public.conversations WHERE id != NEW.id AND metadata->>'slug' = candidate_slug) LOOP
            candidate_slug := base_slug || counter::text;
            counter := counter + 1;
        END LOOP;
        
        NEW.metadata := NEW.metadata || jsonb_build_object('slug', candidate_slug);
    END IF;
    RETURN NEW;
END;


-- Function: create_direct_message

DECLARE
  new_conv_id UUID;
  existing_conv_id UUID;
  recent_dm_count INTEGER;
BEGIN
  -- 1. Prevent concurrent creation of duplicate DMs
  SELECT c.id INTO existing_conv_id
  FROM public.conversations c
  JOIN public.conversation_members cm1 ON c.id = cm1.conversation_id
  JOIN public.conversation_members cm2 ON c.id = cm2.conversation_id
  WHERE c.type = 'dm' 
    AND cm1.user_id = auth.uid() 
    AND cm2.user_id = target_user_id
  LIMIT 1;

  IF existing_conv_id IS NOT NULL THEN
      RETURN existing_conv_id;
  END IF;

  -- 2. Anti-Spam: Limit new DMs to 15 per 24 hours to prevent DB blooming
  SELECT COUNT(*) INTO recent_dm_count
  FROM public.conversations c
  JOIN public.conversation_members cm ON c.id = cm.conversation_id
  WHERE c.type = 'dm' 
    AND cm.user_id = auth.uid()
    AND c.created_at > (now() - interval '24 hours');

  IF recent_dm_count >= 15 THEN
      RAISE EXCEPTION 'Anti-Spam limits engaged: You have reached the maximum number of new direct message threads (15) allowed per 24 hours.';
  END IF;

  -- 3. Create DM
  INSERT INTO public.conversations (type) VALUES ('dm') RETURNING id INTO new_conv_id;
  
  INSERT INTO public.conversation_members (conversation_id, user_id) 
  VALUES (new_conv_id, auth.uid()), (new_conv_id, target_user_id);
  
  RETURN new_conv_id;
END;


-- Function: enforce_squad_message_rules

DECLARE
    v_role text;
    v_muted_until timestamp with time zone;
    v_members_can_post boolean;
    v_members_can_poll boolean;
    v_type text;
BEGIN
    SELECT type, 
           COALESCE((metadata->>'members_can_post')::boolean, true),
           COALESCE((metadata->>'members_can_poll')::boolean, true)
    INTO v_type, v_members_can_post, v_members_can_poll 
    FROM public.conversations 
    WHERE id = NEW.conversation_id;

    IF v_type = 'group' THEN
        SELECT role, muted_until INTO v_role, v_muted_until
        FROM public.conversation_members
        WHERE conversation_id = NEW.conversation_id AND user_id = NEW.sender_id;

        IF v_role IS NULL THEN RAISE EXCEPTION 'Access Denied: You are not a member of this squad.'; END IF;
        IF v_muted_until IS NOT NULL AND v_muted_until > now() THEN RAISE EXCEPTION 'Access Denied: You are currently restricted from posting.'; END IF;
        IF v_members_can_post = false AND v_role NOT IN ('owner', 'admin') THEN RAISE EXCEPTION 'Access Denied: Administrators have temporarily disabled posting.'; END IF;

        -- Intercept Poll Attachments and check permissions
        IF NEW.attachments IS NOT NULL AND jsonb_typeof(NEW.attachments) = 'array' THEN
            IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.attachments) AS elem WHERE elem->>'type' = 'poll') THEN
                IF v_members_can_poll = false AND v_role NOT IN ('owner', 'admin') THEN
                    RAISE EXCEPTION 'Access Denied: Administrators have disabled polling for members.';
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;


-- Function: leave_squad

DECLARE
    v_role text;
BEGIN
    SELECT role INTO v_role FROM public.conversation_members
    WHERE conversation_id = req_conv_id AND user_id = auth.uid();
    
    IF v_role = 'owner' THEN
        RAISE EXCEPTION 'Owners cannot leave their own group. You must delete the group instead.';
    END IF;

    DELETE FROM public.conversation_members
    WHERE conversation_id = req_conv_id AND user_id = auth.uid();
END;


-- Function: handle_payment_approval_trigger

DECLARE
    v_duration INTERVAL;
    v_expires_at TIMESTAMPTZ;
BEGIN
    IF NEW.status = 'approved' AND (OLD.status IS DISTINCT FROM 'approved') THEN
        IF NEW.plan = 'semester' THEN
            v_duration := INTERVAL '6 months';
        ELSE
            v_duration := INTERVAL '1 year';
        END IF;

        v_expires_at := now() + v_duration;

        -- If discount was applied, burn the credits from the user's ledger!
        IF NEW.credits_applied > 0 THEN
            INSERT INTO public.linkoin_transactions (
                user_id,
                amount,
                transaction_type,
                description,
                idempotency_key
            ) VALUES (
                NEW.user_id,
                -NEW.credits_applied,
                'burn',
                'Membership Discount (' || NEW.plan || ' plan)',
                'prem_discount_burn_' || NEW.id::text
            ) ON CONFLICT (idempotency_key) DO NOTHING;
        END IF;

        -- Raise transaction-local bypass flag
        PERFORM set_config('linkup.bypass_protect', 'true', true);

        -- Activate Gold Pass on profile
        UPDATE public.profiles
        SET is_pro = true,
            pro_expires_at = v_expires_at,
            updated_at = now()
        WHERE id = NEW.user_id;

        -- Drop bypass flag
        PERFORM set_config('linkup.bypass_protect', 'false', true);

        -- Dispatch notification to the user
        INSERT INTO public.notifications (
            user_id,
            type,
            title,
            description,
            icon,
            action_data
        ) VALUES (
            NEW.user_id,
            'reward',
            'LinkUp Gold Activated! 👑',
            'Your payment has been verified. Welcome to LinkUp Gold Pass with full access to Miron and Exam archives!',
            'fa-crown',
            jsonb_build_object('action', 'open_profile')
        );
    END IF;

    RETURN NEW;
END;


-- Function: enforce_forward_privacy

DECLARE
   origin_privacy text;
   origin_type text;
   real_sender_name text;
   real_sender_avatar text;
BEGIN
   IF NEW.forward_meta IS NOT NULL AND NEW.forward_meta->>'original_conversation_id' IS NOT NULL THEN
      -- Fetch the truth about the origin conversation
      SELECT type, metadata->>'privacy' INTO origin_type, origin_privacy
      FROM public.conversations 
      WHERE id = (NEW.forward_meta->>'original_conversation_id')::uuid;

      -- BLOCK 1: Absolute blockade against extracting from private groups
      IF origin_type = 'group' AND origin_privacy = 'private' THEN
         RAISE EXCEPTION 'Access Denied: Cannot forward messages originating from a private group.';
      END IF;

      -- BLOCK 2: Anti-Spoofing. Force overwrite the sender's identity with DB truth.
      IF NEW.forward_meta->>'original_sender_id' IS NOT NULL THEN
          SELECT full_name, avatar_url INTO real_sender_name, real_sender_avatar
          FROM public.profiles
          WHERE id = (NEW.forward_meta->>'original_sender_id')::uuid;

          IF FOUND THEN
              -- Overwrite whatever the client sent with the absolute truth
              NEW.forward_meta := jsonb_set(NEW.forward_meta, '{original_sender_name}', to_jsonb(real_sender_name), true);
              NEW.forward_meta := jsonb_set(NEW.forward_meta, '{original_sender_avatar}', to_jsonb(COALESCE(real_sender_avatar, '')), true);
          ELSE
              -- If sender ID doesn't exist, flag it
              NEW.forward_meta := jsonb_set(NEW.forward_meta, '{original_sender_name}', '"Deleted Account"', true);
          END IF;
      END IF;
   END IF;
   RETURN NEW;
END;


-- Function: squad_ban_member

DECLARE
    executor_role text;
    target_role text;
BEGIN
    SELECT role INTO executor_role FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = auth.uid();
    IF executor_role NOT IN ('owner', 'admin') THEN RAISE EXCEPTION 'Access Denied: Administrative privileges required.'; END IF;

    SELECT role INTO target_role FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = req_target_id;
    
    IF target_role = 'owner' THEN RAISE EXCEPTION 'Mutiny Prevented: You cannot ban the group owner.'; END IF;
    IF target_role = 'admin' AND executor_role != 'owner' THEN RAISE EXCEPTION 'Hierarchy Violation: Only the owner can ban an admin.'; END IF;

    INSERT INTO public.squad_bans (conversation_id, user_id, banned_until) 
    VALUES (req_conv_id, req_target_id, req_banned_until)
    ON CONFLICT (conversation_id, user_id) 
    DO UPDATE SET banned_until = EXCLUDED.banned_until;
    
    DELETE FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = req_target_id;
END;


-- Function: squad_mute_member

DECLARE
    executor_role text;
    target_role text;
BEGIN
    SELECT role INTO executor_role FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = auth.uid();
    IF executor_role NOT IN ('owner', 'admin') THEN RAISE EXCEPTION 'Access Denied: Administrative privileges required.'; END IF;

    SELECT role INTO target_role FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = req_target_id;
    
    IF target_role = 'owner' THEN RAISE EXCEPTION 'Mutiny Prevented: You cannot mute the group owner.'; END IF;
    IF target_role = 'admin' AND executor_role != 'owner' THEN RAISE EXCEPTION 'Hierarchy Violation: Only the owner can mute an admin.'; END IF;

    UPDATE public.conversation_members SET muted_until = req_muted_until 
    WHERE conversation_id = req_conv_id AND user_id = req_target_id;
END;


-- Function: rate_limit_messages_fn

DECLARE
    recent_count INTEGER;
BEGIN
    IF auth.role() = 'authenticated' THEN
        -- Count how many messages this user sent in the last 60 seconds
        SELECT COUNT(*) INTO recent_count
        FROM public.messages
        WHERE sender_id = NEW.sender_id
        AND created_at > (now() - interval '1 minute');

        -- Cap at 60 messages per minute (1 per second on average is plenty)
        IF recent_count >= 60 THEN
            RAISE EXCEPTION 'Rate Limit Exceeded: You are sending messages too quickly. Please wait a minute.';
        END IF;
    END IF;
    RETURN NEW;
END;


-- Function: enforce_attachment_limits

BEGIN
    -- Check if attachments exist and if the array length exceeds 10
    IF NEW.attachments IS NOT NULL AND jsonb_array_length(NEW.attachments) > 10 THEN
        RAISE EXCEPTION 'Payload Rejected: Maximum of 10 attachments allowed per message.';
    END IF;
    RETURN NEW;
END;


-- Function: reply_to_peer_question

DECLARE
    v_asker_id uuid;
    v_q_title text;
    v_dm_id uuid;
    v_replier_name text;
    v_msg_id uuid;
BEGIN
    -- Locate target
    SELECT user_id, title INTO v_asker_id, v_q_title FROM public.peer_questions WHERE id = req_question_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;
    IF v_asker_id = auth.uid() THEN RAISE EXCEPTION 'Cannot reply to your own question.'; END IF;

    -- Get sender identity
    SELECT full_name INTO v_replier_name FROM public.profiles WHERE id = auth.uid();

    -- Instanciate or grab existing DM via our previous robust RPC
    v_dm_id := public.create_direct_message(v_asker_id);

    -- Insert the quoted message context and the reply, returning the specific message ID
    INSERT INTO public.messages (conversation_id, sender_id, text)
    VALUES (v_dm_id, auth.uid(), 'Replying to your question: "' || v_q_title || '"' || E'\n\n' || req_reply_text)
    RETURNING id INTO v_msg_id;

    -- [NEW]: Increment the real reply counter
    UPDATE public.peer_questions
    SET replies_count = replies_count + 1
    WHERE id = req_question_id;

    -- Fire the refined notification with exact deep-link payload
    INSERT INTO public.notifications (user_id, type, title, description, icon, action_data)
    VALUES (
        v_asker_id, 
        'study', 
        v_replier_name || ' answered your question!', 
        'They replied to your question regarding "' || v_q_title || '".',
        'fa-comment-dots',
        jsonb_build_object('action', 'open_chat', 'conversation_id', v_dm_id, 'message_id', v_msg_id, 'chat_type', 'dm')
    );
END;


-- Function: force_live_question_defaults_fn

BEGIN
    IF auth.role() = 'authenticated' THEN
        -- Strip any malicious auto-approval or pin attempts
        NEW.status := 'pending';
        NEW.is_pinned := false;
        
        -- Strictly force the real sender identity (No identity spoofing!)
        NEW.sender_id := auth.uid();
    END IF;
    RETURN NEW;
END;


-- Function: prevent_msg_tampering_fn

BEGIN
    IF auth.role() = 'authenticated' THEN
        -- Prevent teleportation & impersonation
        IF NEW.conversation_id != OLD.conversation_id THEN RAISE EXCEPTION 'Security Violation: Cannot move messages.'; END IF;
        IF NEW.sender_id != OLD.sender_id THEN RAISE EXCEPTION 'Security Violation: Cannot change sender.'; END IF;
        IF NEW.forward_meta IS DISTINCT FROM OLD.forward_meta THEN RAISE EXCEPTION 'Security Violation: Cannot tamper with forward metadata.'; END IF;
        IF NEW.attachments IS DISTINCT FROM OLD.attachments THEN RAISE EXCEPTION 'Security Violation: Cannot alter message attachments.'; END IF;
        IF NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id THEN RAISE EXCEPTION 'Security Violation: Cannot alter reply target.'; END IF;
        
        -- Prevent editing messages older than 24 hours & FORCE the is_edited flag
        IF NEW.text IS DISTINCT FROM OLD.text THEN
            IF OLD.created_at < (now() - interval '24 hours') THEN
                RAISE EXCEPTION 'Time Limit Exceeded: Messages cannot be edited after 24 hours.';
            END IF;
            NEW.is_edited := true; -- OVERWRITE CLIENT PAYLOAD
        END IF;
    END IF;
    RETURN NEW;
END;


-- Function: delete_associated_audio_from_bucket

DECLARE
    v_url  TEXT;
    v_key  TEXT;
    v_folder TEXT;
    v_path TEXT;
BEGIN
    IF OLD.id IS NULL THEN
        RETURN OLD;
    END IF;

    SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'SUPABASE_URL' LIMIT 1;

    SELECT decrypted_secret INTO v_key
    FROM vault.decrypted_secrets WHERE name = 'SUPABASE_SERVICE_ROLE_KEY' LIMIT 1;

    -- Never block the row delete just because cleanup can't run
    IF v_url IS NULL OR v_key IS NULL THEN
        RAISE WARNING 'delete_associated_audio_from_bucket: vault secrets missing, skipping storage cleanup';
        RETURN OLD;
    END IF;

    v_folder := regexp_replace(lower(trim(COALESCE(OLD.course_code, 'misc'))), '\s+', '_', 'g');
    v_folder := regexp_replace(v_folder, '[^a-z0-9_\-]', '', 'g');
    v_path   := v_folder || '/' || OLD.id || '.mp3';

    BEGIN
        PERFORM net.http_delete(
            url := rtrim(v_url, '/') || '/storage/v1/object/book-audio-lectures/' || v_path,
            headers := jsonb_build_object(
                'Authorization', 'Bearer ' || v_key,
                'apikey', v_key
            )
        );
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'delete_associated_audio_from_bucket: % ', SQLERRM;
    END;

    RETURN OLD;
END;


-- Function: cast_poll_vote

DECLARE
    v_msg record;
    v_poll jsonb;
    v_deadline timestamptz;
    v_allow_revote boolean;
    v_allow_multiple boolean;
    v_has_voted boolean;
BEGIN
    SELECT * INTO v_msg FROM public.messages WHERE id = req_message_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Message not found'; END IF;
    
    -- Extract the poll attachment
    SELECT elem INTO v_poll FROM jsonb_array_elements(v_msg.attachments) AS elem WHERE elem->>'type' = 'poll' LIMIT 1;
    IF v_poll IS NULL THEN RAISE EXCEPTION 'No poll found in this message'; END IF;
    
    -- Load physics settings
    v_deadline := (v_poll->'poll_data'->>'deadline')::timestamptz;
    v_allow_revote := COALESCE((v_poll->'poll_data'->>'allow_revote')::boolean, false);
    v_allow_multiple := COALESCE((v_poll->'poll_data'->>'multiple_answers')::boolean, false);
    
    -- Check temporal boundaries
    IF v_deadline IS NOT NULL AND v_deadline < now() THEN
        RAISE EXCEPTION 'Poll has ended';
    END IF;
    
    -- If single-choice, purge other selections
    IF NOT v_allow_multiple THEN
        DELETE FROM public.poll_votes 
        WHERE message_id = req_message_id AND user_id = auth.uid() AND option_index != req_option_index;
    END IF;
    
    -- Check specific vote existence for toggling
    SELECT EXISTS(SELECT 1 FROM public.poll_votes WHERE message_id = req_message_id AND user_id = auth.uid() AND option_index = req_option_index) INTO v_has_voted;
    
    IF v_has_voted THEN
        IF v_allow_revote THEN
            DELETE FROM public.poll_votes WHERE message_id = req_message_id AND user_id = auth.uid() AND option_index = req_option_index;
        ELSE
            RAISE EXCEPTION 'Revoting is disabled for this poll';
        END IF;
    ELSE
        INSERT INTO public.poll_votes (message_id, user_id, option_index) VALUES (req_message_id, auth.uid(), req_option_index);
    END IF;
END;


-- Function: get_available_books

  SELECT 
    b.title AS pdf_name, 
    count(bp.id)::int AS completed_pages,
    coalesce(min(bp.page_number), 1)::int AS min_page,
    coalesce(max(bp.page_number), 1)::int AS max_page
  FROM public.books b
  JOIN public.book_pages bp ON bp.book_id = b.id
  GROUP BY b.id, b.title
  ORDER BY b.title ASC;


-- Function: log_gemini_error

BEGIN
  INSERT INTO public.gemini_error_log (kind, model_id, api_key_id, http_status, error_status, message)
  VALUES (p_kind, p_model, p_key_id, p_http_status, p_error_status, left(COALESCE(p_message, ''), 2000));

  -- Rolling window: keep the newest ~5000 rows
  IF random() < 0.05 THEN
    DELETE FROM public.gemini_error_log
    WHERE id <= (SELECT max(id) FROM public.gemini_error_log) - 5000;
  END IF;
END;


-- Function: check_phone_registered

BEGIN
    RETURN EXISTS (SELECT 1 FROM public.profiles WHERE phone = req_phone);
END;


-- Function: get_live_study_sessions

#variable_conflict use_column
DECLARE
    my_uni uuid;
    my_stream text;
BEGIN
    -- Get the viewer's academic profile
    SELECT university_id, freshman_stream INTO my_uni, my_stream
    FROM public.profiles WHERE profiles.id = req_user_id;

    RETURN QUERY
    WITH EligibleSessions AS (
        SELECT s.id, s.conversation_id, s.course_name, s.lesson_topic, s.active_user_ids, s.last_updated_at
        FROM public.live_study_sessions s
        JOIN public.conversations c ON s.conversation_id = c.id
        WHERE 
        -- Exclude Private Groups completely
        (c.metadata->>'privacy' = 'public' OR c.metadata->>'privacy' IS NULL)
        -- STRICT GHOST SHIELD: Session must be explicitly flagged live AND have a fresh heartbeat within 45 seconds
        AND COALESCE((c.metadata->>'is_live')::boolean, false) = true
        AND COALESCE(c.metadata->>'live_status', '') = 'active'
        AND c.metadata->>'live_heartbeat' IS NOT NULL
        AND (c.metadata->>'live_heartbeat')::timestamptz > now() - interval '45 seconds'
        AND
        -- Miron's Intelligent Course Routing Filter (Safely handles NULL streams)
        CASE 
            WHEN s.course_name ILIKE ANY(ARRAY['%Biology%', '%Chemistry%', '%Physics%']) THEN COALESCE(my_stream, '') = 'Natural Science'
            WHEN s.course_name ILIKE ANY(ARRAY['%Geography%', '%History%', '%Anthropology%']) THEN COALESCE(my_stream, '') = 'Social Science'
            ELSE TRUE 
        END
    ),
    SessionStats AS (
        SELECT 
            es.id AS sid,
            (SELECT count(*) FROM public.profiles p WHERE p.id = ANY(es.active_user_ids) AND p.id != req_user_id AND p.university_id = my_uni AND p.freshman_stream = my_stream) AS classmates_count,
            (SELECT count(*) FROM public.profiles p WHERE p.id = ANY(es.active_user_ids) AND p.id != req_user_id AND p.university_id = my_uni AND p.freshman_stream != my_stream) AS campus_mates_count,
            (SELECT count(*) FROM public.profiles p WHERE p.id = ANY(es.active_user_ids) AND p.id != req_user_id AND p.university_id != my_uni AND p.freshman_stream = my_stream) AS scholars_count,
            cardinality(es.active_user_ids) AS total_count
        FROM EligibleSessions es
    )
    SELECT 
        es.id,
        es.conversation_id,
        es.course_name,
        es.lesson_topic,
        CASE
            WHEN ss.classmates_count > 0 THEN 
                ss.classmates_count::text || ' classmates from your stream are studying this right now. Join and share notes!'
            WHEN ss.campus_mates_count > 0 THEN 
                ss.campus_mates_count::text || ' students from your campus are studying this right now. Join and share notes!'
            WHEN ss.scholars_count > 0 THEN 
                ss.scholars_count::text || ' freshman scholars from other universities are studying this right now.'
            ELSE 
                ss.total_count::text || ' students are studying this right now. Join the session!'
        END AS dynamic_message,
        ss.total_count::integer AS participant_count,
        es.last_updated_at
    FROM EligibleSessions es
    JOIN SessionStats ss ON es.id = ss.sid
    WHERE ss.total_count > 0
    ORDER BY ss.classmates_count DESC, ss.total_count DESC, es.last_updated_at DESC
    LIMIT 5;
END;


-- Function: check_phone_link_status

DECLARE
    v_user_id uuid;
    v_email text;
    v_is_transient boolean := false;
    v_local_part text;
    v_domain_part text;
    v_masked_email text;
    v_len int;
BEGIN
    -- 1. Find the profile holding this phone number
    SELECT id INTO v_user_id 
    FROM public.profiles 
    WHERE phone = req_phone 
    LIMIT 1;

    -- If no profile has this phone, it is available
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('exists', false);
    END IF;

    -- 2. Fetch the associated auth email
    SELECT email INTO v_email 
    FROM auth.users 
    WHERE id = v_user_id 
    LIMIT 1;

    IF v_email IS NULL THEN
        RETURN jsonb_build_object('exists', false);
    END IF;

    -- 3. Determine if the account is a transient Telegram-only placeholder
    IF v_email LIKE '%@linkup.invalid' THEN
        v_is_transient := true;
    END IF;

    -- 4. Apply dynamic length-aware masking
    v_local_part := split_part(v_email, '@', 1);
    v_domain_part := split_part(v_email, '@', 2);
    v_len := length(v_local_part);

    IF v_len <= 1 THEN
        v_masked_email := '*@' || v_domain_part;
    ELSIF v_len = 2 THEN
        v_masked_email := left(v_local_part, 1) || '*@' || v_domain_part;
    ELSIF v_len <= 4 THEN
        v_masked_email := left(v_local_part, 1) || repeat('*', v_len - 2) || right(v_local_part, 1) || '@' || v_domain_part;
    ELSE
        -- 5 or more characters: Show first 2, hide middle, show last 2
        v_masked_email := left(v_local_part, 2) || repeat('*', v_len - 4) || right(v_local_part, 2) || '@' || v_domain_part;
    END IF;

    RETURN jsonb_build_object(
        'exists', true,
        'is_transient', v_is_transient,
        'masked_email', v_masked_email
    );
END;


-- Function: acquire_question_answers_jobs

BEGIN
    RETURN QUERY
    WITH locked AS (
        SELECT question_id
        FROM public.question_processing_progress
        WHERE book_id = p_book_id AND status = 'pending'
        LIMIT p_limit
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.question_processing_progress qpp
    SET status = 'processing', processed_at = now()
    FROM locked
    WHERE qpp.question_id = locked.question_id
    RETURNING qpp.question_id;
END;


-- Function: kill_live_session

DECLARE
    v_role text;
    v_host_id text;
BEGIN
    SELECT metadata->>'live_host_id' INTO v_host_id 
    FROM public.conversations WHERE id = conv_id;
    
    SELECT role INTO v_role 
    FROM public.conversation_members 
    WHERE conversation_id = conv_id AND user_id = auth.uid();

    -- Authorize: Either active host, group admin, or group owner
    IF auth.uid()::text != COALESCE(v_host_id, '') AND (v_role IS NULL OR v_role NOT IN ('owner', 'admin')) THEN
        RAISE EXCEPTION 'Security Violation: You are not authorized to terminate this broadcast.';
    END IF;

    -- 1. Strip all live metadata from conversation
    UPDATE public.conversations 
    SET metadata = metadata - 'is_live' - 'live_host_id' - 'live_status' - 'live_heartbeat' - 'live_started_at' - 'live_topic'
    WHERE id = conv_id;

    -- 2. Hard-delete active session record
    DELETE FROM public.live_study_sessions WHERE conversation_id = conv_id;
END;


-- Function: resolve_toc_book_page

DECLARE
  v_clean_page text;
  v_footer_pages integer[];
  v_clean_title text;
  v_stripped_title text;
  v_matched_page integer;
BEGIN
  v_clean_page := lower(trim(COALESCE(p_raw_page, '')));
  IF v_clean_page = '' THEN
    RETURN NULL;
  END IF;

  -- 1. Printed footer match across book_pages
  SELECT array_agg(bp.page_number ORDER BY bp.page_number ASC)
  INTO v_footer_pages
  FROM public.book_pages bp
  WHERE bp.book_id = p_book_id
    AND jsonb_typeof(bp.content_json) = 'array'
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(bp.content_json) AS blk
      WHERE jsonb_typeof(blk) = 'object'
        AND lower(COALESCE(blk->>'type', '')) LIKE '%footer%'
        AND blk->>'val' IS NOT NULL
        AND lower(trim(blk->>'val')) = v_clean_page
    );

  IF cardinality(v_footer_pages) = 1 THEN
    RETURN v_footer_pages[1];
  ELSIF cardinality(v_footer_pages) > 1 THEN
    -- Duplicate footer tie-breaker (e.g. MATH 1011 p.105, MATH 1012 p.123)
    v_clean_title := lower(trim(regexp_replace(regexp_replace(
      COALESCE(p_title, ''),
      '<[^>]+>', '', 'g'
    ), '[[:space:]]+', ' ', 'g')));

    IF v_clean_title <> '' THEN
      v_stripped_title := trim(regexp_replace(
        v_clean_title,
        '^(?:(?:chapter|unit)[[:space:]-]+[0-9a-z]+|(?:[0-9]+(?:\.[[:space:]]*[0-9]+)*))[:.[:space:]-]*',
        '',
        'i'
      ));

      SELECT bp.page_number
      INTO v_matched_page
      FROM public.book_pages bp
      CROSS JOIN LATERAL jsonb_array_elements(bp.content_json) AS blk
      CROSS JOIN LATERAL (
        SELECT
          lower(COALESCE(blk->>'type', '')) AS btype,
          lower(trim(regexp_replace(regexp_replace(
            COALESCE(blk->>'body', blk->>'title', blk->>'label', ''),
            '<[^>]+>', '', 'g'
          ), '[[:space:]]+', ' ', 'g'))) AS bclean
      ) norm
      CROSS JOIN LATERAL (
        SELECT trim(regexp_replace(
          norm.bclean,
          '^(?:(?:chapter|unit)[[:space:]-]+[0-9a-z]+|(?:[0-9]+(?:\.[[:space:]]*[0-9]+)*))[:.[:space:]-]*',
          '',
          'i'
        )) AS bstrip
      ) st
      WHERE bp.book_id = p_book_id
        AND bp.page_number = ANY(v_footer_pages)
        AND jsonb_typeof(bp.content_json) = 'array'
        AND jsonb_typeof(blk) = 'object'
        AND (
          norm.btype = ANY (ARRAY[
            'header', 'mced-sub-header', 'chem-sub-header', 'emte-sub-header', 'entre-sub-header',
            'glaf-sub-header', 'math-sub-header', 'geog-sub-header', 'psych-sub-header', 'phys-sub-header',
            'spsc-sub-header', 'econ-sub-header', 'flen-sub-header', 'chem-review', 'flen2-part-header',
            'econ-review', 'emte-chapter-header', 'geog-chapter-header', 'geog-review-box',
            'emte-review-questions', 'history-unit-header', 'entre-review', 'phys-chapter-header',
            'unit-outcomes', 'flen2-unit-title', 'econ-summary', 'glaf-chapter-header', 'glaf-exercise',
            'mced-chapter-header', 'spsc-chapter-header', 'flen-chapter-header', 'math-chapter-header',
            'flen2-sub-header', 'flen2-reading-header', 'section-header', 'unit-header',
            'chem-chapter-header', 'chapter-title', 'mced-activity', 'entre-chapter-header'
          ])
          OR norm.btype ~ '(header|title|sub|review|summary|exercise)'
        )
        AND (
          norm.bclean = v_clean_title
          OR (
            length(st.bstrip) >= 2 AND length(v_stripped_title) >= 2
            AND (
              st.bstrip = v_stripped_title
              OR position(v_stripped_title IN st.bstrip) > 0
              OR position(st.bstrip IN v_stripped_title) > 0
            )
          )
        )
      ORDER BY (norm.bclean = v_clean_title) DESC, bp.page_number ASC
      LIMIT 1;

      IF v_matched_page IS NOT NULL THEN
        RETURN v_matched_page;
      END IF;
    END IF;

    RETURN v_footer_pages[1];
  END IF;

  -- 2. Canvas page_number direct match (covers books without printed footers)
  SELECT bp.page_number
  INTO v_matched_page
  FROM public.book_pages bp
  WHERE bp.book_id = p_book_id
    AND bp.page_number::text = trim(p_raw_page)
  ORDER BY bp.page_number ASC
  LIMIT 1;

  IF v_matched_page IS NOT NULL THEN
    RETURN v_matched_page;
  END IF;

  -- 3. Legacy offset fallback
  IF trim(p_raw_page) ~ '^[0-9]+$' THEN
    RETURN GREATEST(1, trim(p_raw_page)::int + COALESCE(p_page_offset, 0));
  END IF;

  RETURN NULL;
END;


-- Function: get_my_referrals

DECLARE
    result jsonb;
BEGIN
    SELECT jsonb_agg(jsonb_build_object(
        'id', r.id,
        'status', r.status,
        'created_at', r.created_at,
        'referee_name', p.full_name,
        'referee_username', p.username,
        'referee_avatar', p.avatar_url
    ) ORDER BY r.created_at DESC) INTO result
    FROM public.referrals r
    JOIN public.profiles p ON p.id = r.referee_id
    WHERE r.referrer_id = auth.uid();
    
    RETURN COALESCE(result, '[]'::jsonb);
END;


-- Function: update_user_streak

DECLARE
    v_today date;
    v_yesterday date;
    v_last_update date;
BEGIN
    v_today := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
    v_yesterday := v_today - interval '1 day';
    
    -- Lock row for safety
    SELECT last_streak_update INTO v_last_update
    FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
    
    IF v_last_update IS NULL OR v_last_update < v_yesterday THEN
        -- Streak broken or first ever load
        UPDATE public.profiles 
        SET current_streak = 1, last_streak_update = v_today
        WHERE id = auth.uid();
    ELSIF v_last_update = v_yesterday THEN
        -- Active yesterday, increment!
        UPDATE public.profiles 
        SET current_streak = current_streak + 1,
            longest_streak = GREATEST(longest_streak, current_streak + 1),
            last_streak_update = v_today
        WHERE id = auth.uid();
    END IF;
    -- If v_last_update = v_today, they already checked in. Do nothing.
END;


-- Function: sync_linkoin_balance

BEGIN
    -- Raise transaction-local bypass flag
    PERFORM set_config('linkup.bypass_protect', 'true', true);

    UPDATE public.profiles
    SET linkoin_balance = COALESCE(linkoin_balance, 0) + NEW.amount
    WHERE id = NEW.user_id;

    -- Drop bypass flag
    PERFORM set_config('linkup.bypass_protect', 'false', true);

    RETURN NEW;
END;


-- Function: trigger_referral_reward

DECLARE
    v_referral record;
    v_referrer_key text;
    v_clean_phone text;
    v_phone_ref_key text;
BEGIN
    IF NEW.registered_with_telegram = true AND (OLD.registered_with_telegram IS DISTINCT FROM true) THEN
        SELECT * INTO v_referral FROM public.referrals WHERE referee_id = NEW.id AND status = 'pending' LIMIT 1;
        
        IF v_referral IS NOT NULL THEN
            v_referrer_key := 'ref_bonus_tgid_' || COALESCE(NEW.telegram_id::text, NEW.id::text);
            v_clean_phone := regexp_replace(COALESCE(NEW.phone, ''), '[^0-9]', '', 'g');
            v_phone_ref_key := CASE WHEN v_clean_phone <> '' THEN 'ref_bonus_phone_' || v_clean_phone ELSE NULL END;

            -- Check if this Telegram ID or phone number was ever a referee before
            IF NOT EXISTS (
                SELECT 1 FROM public.linkoin_transactions
                WHERE idempotency_key = v_referrer_key
                   OR (v_phone_ref_key IS NOT NULL AND idempotency_key = v_phone_ref_key)
            ) THEN
                UPDATE public.referrals SET status = 'completed' WHERE id = v_referral.id;
                
                INSERT INTO public.linkoin_transactions (user_id, amount, transaction_type, description, idempotency_key)
                VALUES (v_referral.referrer_id, 30, 'reward', 'Squad Network Invite Bonus', v_referrer_key)
                ON CONFLICT (idempotency_key) DO NOTHING;

                IF v_phone_ref_key IS NOT NULL THEN
                    INSERT INTO public.linkoin_transactions (user_id, amount, transaction_type, description, idempotency_key)
                    VALUES (v_referral.referrer_id, 0, 'sentinel', 'Referee Phone Lock Sentinel', v_phone_ref_key)
                    ON CONFLICT (idempotency_key) DO NOTHING;
                END IF;
            ELSE
                UPDATE public.referrals SET status = 'completed' WHERE id = v_referral.id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;


-- Function: get_current_streak_mission

DECLARE
    v_semester int;
    v_current int;
    v_target int;
    v_reward int;
    v_claimed boolean;
BEGIN
    SELECT COALESCE((value->>'semester')::int, 1) INTO v_semester FROM public.system_config WHERE key = 'academic_calendar';
    SELECT current_streak INTO v_current FROM public.profiles WHERE id = auth.uid();
    
    -- Progressively scan targets. Stops and returns the FIRST unclaimed one.
    FOREACH v_target IN ARRAY ARRAY[7, 15, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360]
    LOOP
        SELECT EXISTS(
            SELECT 1 FROM public.linkoin_transactions 
            WHERE idempotency_key = 'streak_claim_' || v_target::text || '_' || auth.uid()::text || '_sem' || v_semester::text
        ) INTO v_claimed;
        
        IF NOT v_claimed THEN
            IF v_target = 7 THEN v_reward := 70;
            ELSIF v_target = 15 THEN v_reward := 150;
            ELSIF v_target = 30 THEN v_reward := 300;
            ELSIF v_target = 60 THEN v_reward := 400;
            ELSE v_reward := 500 + (((v_target - 90) / 30) * 100);
            END IF;
            
            RETURN jsonb_build_object(
                'target', v_target, 
                'reward', v_reward, 
                'status', CASE WHEN v_current >= v_target THEN 'claimable' ELSE 'in_progress' END, 
                'current', v_current
            );
        END IF;
    END LOOP;
    RETURN jsonb_build_object('status', 'maxed_out');
END;


-- Function: claim_streak_milestone

DECLARE
    v_semester int;
    v_current int;
    v_reward int;
    v_key text;
BEGIN
    SELECT COALESCE((value->>'semester')::int, 1) INTO v_semester FROM public.system_config WHERE key = 'academic_calendar';
    SELECT current_streak INTO v_current FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
    
    IF v_current < p_target THEN RAISE EXCEPTION 'Streak target not reached yet.'; END IF;
    
    v_key := 'streak_claim_' || p_target::text || '_' || auth.uid()::text || '_sem' || v_semester::text;
    IF EXISTS (SELECT 1 FROM public.linkoin_transactions WHERE idempotency_key = v_key) THEN
        RAISE EXCEPTION 'Milestone already claimed.';
    END IF;
    
    IF p_target = 7 THEN v_reward := 70;
    ELSIF p_target = 15 THEN v_reward := 150;
    ELSIF p_target = 30 THEN v_reward := 300;
    ELSIF p_target = 60 THEN v_reward := 400;
    ELSE v_reward := 500 + (((p_target - 90) / 30) * 100);
    END IF;
    
    INSERT INTO public.linkoin_transactions (user_id, amount, transaction_type, description, idempotency_key)
    VALUES (auth.uid(), v_reward, 'reward', p_target::text || ' Day Streak Bonus', v_key);
    
    RETURN jsonb_build_object('success', true);
END;


-- Function: check_squad_slug_available

BEGIN
  RETURN NOT EXISTS (SELECT 1 FROM public.conversations WHERE metadata->>'slug' = req_slug);
END;


-- Function: create_study_group

DECLARE
  base_slug text;
  candidate_slug text;
  counter integer := 1;
  new_conv_id uuid;
  final_metadata jsonb;
  owned_count integer;
BEGIN
  SELECT count(*) INTO owned_count 
  FROM public.conversations 
  WHERE owner_id = auth.uid() AND type = 'group';
  
  IF owned_count >= 3 THEN
      RAISE EXCEPTION 'Limit reached. You can only own up to 3 study groups/classes.';
  END IF;

  final_metadata := COALESCE(req_metadata, '{}'::jsonb);

  IF (final_metadata->>'privacy' IS NULL OR final_metadata->>'privacy' = 'public') THEN
      IF final_metadata ? 'slug' AND final_metadata->>'slug' != '' THEN
          base_slug := final_metadata->>'slug';
      ELSE
          base_slug := regexp_replace(lower(req_title), '[^a-z0-9]', '', 'g');
          IF base_slug = '' THEN base_slug := 'squad'; END IF;
      END IF;
      candidate_slug := base_slug;
      LOOP
        WHILE EXISTS (SELECT 1 FROM public.conversations WHERE metadata->>'slug' = candidate_slug) LOOP
          candidate_slug := base_slug || counter::text;
          counter := counter + 1;
        END LOOP;
        BEGIN
          final_metadata := final_metadata || jsonb_build_object('slug', candidate_slug);
          INSERT INTO public.conversations (type, title, metadata, owner_id)
          VALUES ('group', req_title, final_metadata, auth.uid())
          RETURNING id INTO new_conv_id;
          EXIT; 
        EXCEPTION WHEN unique_violation THEN
          candidate_slug := base_slug || counter::text;
          counter := counter + 1;
        END;
      END LOOP;
  ELSE
      INSERT INTO public.conversations (type, title, metadata, owner_id)
      VALUES ('group', req_title, final_metadata, auth.uid())
      RETURNING id INTO new_conv_id;
  END IF;

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  VALUES (new_conv_id, auth.uid(), 'owner');

  RETURN new_conv_id;
END;


-- Function: check_profile_class_membership

BEGIN
    IF NEW.class_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.conversation_members 
            WHERE conversation_id = NEW.class_id AND user_id = NEW.id
        ) THEN
            RAISE EXCEPTION 'You must join the class group before linking it to your profile.';
        END IF;
    END IF;
    RETURN NEW;
END;


-- Function: handle_member_leave_or_kick

BEGIN
    UPDATE public.profiles
    SET class_id = NULL
    WHERE id = OLD.user_id AND class_id = OLD.conversation_id;
    RETURN OLD;
END;


-- Function: get_social_discovery

DECLARE
    my_uni UUID;
    my_dept TEXT;
BEGIN
    SELECT p.university_id, p.department INTO my_uni, my_dept
    FROM public.profiles p WHERE p.id = req_user_id;

    RETURN QUERY
    SELECT 
        p.id, p.full_name, p.username, p.avatar_url, p.university_id, p.department,
        CASE 
            WHEN p.university_id = my_uni AND p.department = my_dept THEN 1
            WHEN p.university_id = my_uni THEN 2
            ELSE 3
        END as tier
    FROM public.profiles p
    WHERE p.id != req_user_id
    AND p.id NOT IN (
        SELECT cm2.user_id
        FROM public.conversation_members cm1
        JOIN public.conversation_members cm2 ON cm1.conversation_id = cm2.conversation_id
        JOIN public.conversations c ON cm1.conversation_id = c.id
        WHERE cm1.user_id = req_user_id AND cm2.user_id != req_user_id AND c.type = 'dm'
    )
    ORDER BY tier ASC, p.last_seen_at DESC NULLS LAST
    LIMIT 30;
END;


-- Function: join_study_group

DECLARE
    ban_record RECORD;
    conv_privacy text;
    db_token text;
BEGIN
    IF req_user_id != auth.uid() THEN
        RAISE EXCEPTION 'Access Denied: You cannot force another user to join a group.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.conversation_members 
        WHERE conversation_id = req_conversation_id AND user_id = req_user_id
    ) THEN
        RETURN;
    END IF;

    -- Privacy verification block
    SELECT metadata->>'privacy', metadata->>'private_invite_token' INTO conv_privacy, db_token 
    FROM public.conversations WHERE id = req_conversation_id;
    
    IF conv_privacy = 'private' THEN
        IF req_token IS NULL OR req_token != db_token THEN
            RAISE EXCEPTION 'Access Denied: This group is private or the invite link is invalid.';
        END IF;
    END IF;

    SELECT banned_until INTO ban_record FROM public.squad_bans WHERE conversation_id = req_conversation_id AND user_id = req_user_id;
    IF FOUND THEN
        IF ban_record.banned_until IS NULL OR ban_record.banned_until > now() THEN
            RAISE EXCEPTION 'Access Denied: You are banned from this group.';
        ELSE
            DELETE FROM public.squad_bans WHERE conversation_id = req_conversation_id AND user_id = req_user_id;
        END IF;
    END IF;

    INSERT INTO public.conversation_members (conversation_id, user_id, role)
    VALUES (req_conversation_id, req_user_id, 'member')
    ON CONFLICT DO NOTHING;
END;


-- Function: revoke_private_invite_link

DECLARE
    v_role text;
    current_meta jsonb;
BEGIN
    SELECT role INTO v_role FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = auth.uid();
    IF v_role != 'owner' THEN
        RAISE EXCEPTION 'Access Denied: Only the owner can revoke an invite link.';
    END IF;
    
    SELECT metadata INTO current_meta FROM public.conversations WHERE id = req_conv_id;
    current_meta := current_meta - 'private_invite_token';

    UPDATE public.conversations SET metadata = current_meta WHERE id = req_conv_id;
END;


-- Function: get_private_group_by_token

DECLARE
    group_record record;
    member_count int;
    user_is_member boolean;
BEGIN
    SELECT id, title, avatar_url, metadata
    INTO group_record
    FROM public.conversations
    WHERE metadata->>'private_invite_token' = req_token AND type = 'group';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or expired invitation link.';
    END IF;

    -- Tally the current roster
    SELECT count(*) INTO member_count FROM public.conversation_members WHERE conversation_id = group_record.id;
    
    -- Evaluate the requester's membership silently
    SELECT EXISTS(SELECT 1 FROM public.conversation_members WHERE conversation_id = group_record.id AND user_id = auth.uid()) INTO user_is_member;

    RETURN jsonb_build_object(
        'id', group_record.id,
        'title', group_record.title,
        'avatar_url', group_record.avatar_url,
        'focus', group_record.metadata->>'focus',
        'member_count', member_count,
        'is_member', user_is_member
    );
END;


-- Function: create_private_invite_link

DECLARE
    v_role text;
    new_token text;
    current_meta jsonb;
BEGIN
    SELECT role INTO v_role FROM public.conversation_members WHERE conversation_id = req_conv_id AND user_id = auth.uid();
    IF v_role != 'owner' THEN
        RAISE EXCEPTION 'Access Denied: Only the owner can generate an invite link.';
    END IF;

    -- Cryptographically secure generation replacing the old md5(random())
    new_token := encode(gen_random_bytes(16), 'hex');
    
    SELECT metadata INTO current_meta FROM public.conversations WHERE id = req_conv_id;
    current_meta := jsonb_set(COALESCE(current_meta, '{}'::jsonb), '{private_invite_token}', to_jsonb(new_token));

    UPDATE public.conversations SET metadata = current_meta WHERE id = req_conv_id;
    RETURN new_token;
END;


-- Function: get_referral_milestones

DECLARE
    v_user_id uuid := auth.uid();
    v_completed_count int := 0;
    v_tier int;
    v_key text;
    v_is_claimed boolean;
    v_milestones jsonb := '[]'::jsonb;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Count distinct completed (phone-verified) referrals
    SELECT count(*)::int INTO v_completed_count
    FROM public.referrals
    WHERE referrer_id = v_user_id AND status = 'completed';

    FOREACH v_tier IN ARRAY ARRAY[3, 7, 15]
    LOOP
        v_key := 'ref_milestone_tier_' || v_tier::text || '_' || v_user_id::text;
        
        SELECT EXISTS (
            SELECT 1 FROM public.linkoin_transactions 
            WHERE idempotency_key = v_key
        ) INTO v_is_claimed;

        v_milestones := v_milestones || jsonb_build_object(
            'tier', v_tier,
            'duration_label', CASE 
                WHEN v_tier = 3 THEN '1 Month Free'
                WHEN v_tier = 7 THEN '1 Semester Free'
                ELSE '1 Year Free'
            END,
            'duration_days', CASE 
                WHEN v_tier = 3 THEN 30
                WHEN v_tier = 7 THEN 180
                ELSE 365
            END,
            'is_unlocked', (v_completed_count >= v_tier),
            'is_claimed', v_is_claimed,
            'current', v_completed_count
        );
    END LOOP;

    RETURN jsonb_build_object(
        'completed_count', v_completed_count,
        'milestones', v_milestones
    );
END;


-- Function: global_network_search

BEGIN
    RETURN QUERY
    -- 1. Search Users
    SELECT 
        p.id,
        'user'::TEXT AS type,
        p.full_name AS title,
        p.username AS subtitle,
        p.avatar_url,
        '{}'::JSONB AS metadata,
        EXISTS (
            SELECT 1 FROM conversation_members cm1
            JOIN conversation_members cm2 ON cm1.conversation_id = cm2.conversation_id
            JOIN conversations c ON cm1.conversation_id = c.id
            WHERE c.type = 'dm' AND cm1.user_id = req_user_id AND cm2.user_id = p.id
        ) AS is_member
    FROM public.profiles p
    WHERE p.id != req_user_id
      AND (p.full_name ILIKE ('%' || search_term || '%') OR p.username ILIKE ('%' || search_term || '%'))
    
    UNION ALL
    
    -- 2. Search Groups
    SELECT 
        c.id,
        'group'::TEXT AS type,
        c.title,
        COALESCE(c.metadata->>'focus', 'General') AS subtitle,
        c.avatar_url,
        COALESCE(c.metadata, '{}'::jsonb) AS metadata,
        EXISTS (
            SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.user_id = req_user_id
        ) AS is_member
    FROM public.conversations c
    WHERE c.type = 'group'
      AND c.title ILIKE ('%' || search_term || '%')
      AND (
          (c.metadata->>'privacy' = 'public' OR c.metadata->>'privacy' IS NULL)
          OR 
          EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.user_id = req_user_id)
      )
    LIMIT 30;
END;


-- Function: get_suggested_squads

BEGIN
    RETURN QUERY
    SELECT 
        c.id AS conversation_id,
        c.title::text AS title,
        COALESCE(c.metadata, '{}'::jsonb) AS metadata,
        (SELECT COUNT(*) FROM public.conversation_members cm WHERE cm.conversation_id = c.id)::integer AS m_count
    FROM public.conversations c
    WHERE c.type::text = 'group'
      AND (c.metadata->>'focus' IS DISTINCT FROM 'Class')
      AND (c.metadata->>'privacy' = 'public' OR c.metadata->>'privacy' IS NULL)
      AND NOT EXISTS (
          SELECT 1 FROM public.conversation_members cm2 
          WHERE cm2.conversation_id = c.id AND cm2.user_id = req_user_id
      )
    ORDER BY m_count DESC, c.created_at DESC
    LIMIT 20;
END;


-- Function: get_campus_classes

DECLARE
    v_uni_id uuid;
    v_dept text;
BEGIN
    SELECT university_id, department INTO v_uni_id, v_dept
    FROM public.profiles WHERE id = req_user_id;

    RETURN QUERY
    SELECT 
        c.id AS conversation_id,
        c.title::text AS title,
        COALESCE(c.metadata, '{}'::jsonb) AS metadata,
        (SELECT COUNT(*) FROM public.conversation_members cm WHERE cm.conversation_id = c.id)::integer AS member_count,
        p.full_name AS owner_name,
        p.avatar_url AS owner_avatar,
        (
            CASE 
                WHEN EXISTS (
                    SELECT 1 FROM conversation_members cm1
                    JOIN conversation_members cm2 ON cm1.conversation_id = cm2.conversation_id
                    JOIN conversations dm ON cm1.conversation_id = dm.id
                    WHERE dm.type = 'dm' AND cm1.user_id = req_user_id AND cm2.user_id = c.owner_id
                ) THEN 10 ELSE 0 
            END
            +
            CASE WHEN p.department = v_dept THEN 5 ELSE 0 END
        )::integer AS relevance_score,
        EXISTS (SELECT 1 FROM public.conversation_members cm WHERE cm.conversation_id = c.id AND cm.user_id = req_user_id) AS is_member
    FROM public.conversations c
    JOIN public.profiles p ON c.owner_id = p.id
    WHERE c.type = 'group'
      AND c.metadata->>'focus' = 'Class'
      AND (c.metadata->>'privacy' = 'public' OR c.metadata->>'privacy' IS NULL)
      AND p.university_id = v_uni_id
    ORDER BY relevance_score DESC, member_count DESC, c.created_at DESC;
END;


-- Function: get_personal_observatory_data

DECLARE
    v_user_id UUID := COALESCE(p_user_id, auth.uid());
    v_current_streak INT := 0;
    v_longest_streak INT := 0;
    v_unique_correct INT := 0;
    v_topics_mastered INT := 0;
    v_srs_graduated INT := 0;
    v_study_mins INT := 0;
    v_raw_score NUMERIC := 0;
    v_mastery_rating INT := 0;
    v_division TEXT := 'Division V';
    v_my_name TEXT;
    v_my_avatar TEXT;
    v_is_pro BOOLEAN := false;
    v_show_on_leaderboard BOOLEAN := true;
    v_my_rank INT := 1;
    v_total_scholars INT := 0;
    v_leaderboard jsonb := '[]'::jsonb;
    v_weekly jsonb := '[]'::jsonb;
    v_user_in_top10 BOOLEAN := false;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('error', 'Unauthenticated');
    END IF;

    SELECT 
        COALESCE(current_streak, 0),
        COALESCE(longest_streak, 0),
        COALESCE(full_name, 'Student'),
        avatar_url,
        COALESCE(is_pro, false),
        COALESCE(show_on_leaderboard, true)
    INTO v_current_streak, v_longest_streak, v_my_name, v_my_avatar, v_is_pro, v_show_on_leaderboard
    FROM public.profiles
    WHERE id = v_user_id;

    SELECT COUNT(DISTINCT question_id)
    INTO v_unique_correct
    FROM public.user_question_attempts
    WHERE user_id = v_user_id AND is_correct = true AND question_id IS NOT NULL;

    SELECT COUNT(*)
    INTO v_topics_mastered
    FROM (
        SELECT course_code, topic_tag
        FROM public.user_question_attempts
        WHERE user_id = v_user_id
        GROUP BY course_code, topic_tag
        HAVING COUNT(*) >= 3 
           AND (COUNT(*) FILTER (WHERE is_correct = true)::float / COUNT(*)::float) >= 0.75
    ) mastered;

    SELECT COUNT(*)
    INTO v_srs_graduated
    FROM public.user_flashcard_srs
    WHERE user_id = v_user_id AND state = 'review' AND interval_days >= 3.0;

    SELECT COALESCE(SUM(LEAST(total_active_seconds, 14400)), 0) / 60
    INTO v_study_mins
    FROM public.user_daily_telemetry
    WHERE user_id = v_user_id;

    v_raw_score := (v_unique_correct * 10) + 
                   (v_topics_mastered * 50) + 
                   (v_srs_graduated * 15) + 
                   (v_study_mins * 0.25) + 
                   (LEAST(v_current_streak, 60) * 15);

    v_mastery_rating := ROUND(GREATEST(0, LEAST(5000, v_raw_score)));

    IF v_mastery_rating >= 3500 THEN
        v_division := 'Division I';
    ELSIF v_mastery_rating >= 2500 THEN
        v_division := 'Division II';
    ELSIF v_mastery_rating >= 1500 THEN
        v_division := 'Division III';
    ELSIF v_mastery_rating >= 600 THEN
        v_division := 'Division IV';
    ELSE
        v_division := 'Division V';
    END IF;

    -- Raise transaction-local bypass flag
    PERFORM set_config('linkup.bypass_protect', 'true', true);

    UPDATE public.profiles
    SET level = v_division
    WHERE id = v_user_id AND level IS DISTINCT FROM v_division;

    -- Drop bypass flag
    PERFORM set_config('linkup.bypass_protect', 'false', true);

    WITH scholar_stats AS (
        SELECT 
            p.id,
            p.full_name,
            p.avatar_url,
            COALESCE(p.is_pro, false) AS is_pro,
            COALESCE(p.show_on_leaderboard, true) AS is_visible,
            ROUND(GREATEST(0, LEAST(5000, 
                (COALESCE(q.unique_correct, 0) * 10) +
                (COALESCE(tm.mastered_count, 0) * 50) +
                (COALESCE(srs.graduated_count, 0) * 15) +
                (COALESCE(tel.study_mins, 0) * 0.25) +
                (LEAST(COALESCE(p.current_streak, 0), 60) * 15)
            )))::int AS mr
        FROM public.profiles p
        LEFT JOIN (
            SELECT user_id, COUNT(DISTINCT question_id) AS unique_correct
            FROM public.user_question_attempts
            WHERE is_correct = true AND question_id IS NOT NULL
            GROUP BY user_id
        ) q ON q.user_id = p.id
        LEFT JOIN (
            SELECT user_id, COUNT(*) AS mastered_count
            FROM (
                SELECT user_id, course_code, topic_tag
                FROM public.user_question_attempts
                GROUP BY user_id, course_code, topic_tag
                HAVING COUNT(*) >= 3 AND (COUNT(*) FILTER (WHERE is_correct = true)::float / COUNT(*)::float) >= 0.75
            ) t GROUP BY user_id
        ) tm ON tm.user_id = p.id
        LEFT JOIN (
            SELECT user_id, COUNT(*) AS graduated_count
            FROM public.user_flashcard_srs
            WHERE state = 'review' AND interval_days >= 3.0
            GROUP BY user_id
        ) srs ON srs.user_id = p.id
        LEFT JOIN (
            SELECT user_id, SUM(LEAST(total_active_seconds, 14400)) / 60 AS study_mins
            FROM public.user_daily_telemetry
            GROUP BY user_id
        ) tel ON tel.user_id = p.id
        WHERE p.show_on_leaderboard = true OR p.id = v_user_id
    ),
    ranked AS (
        SELECT 
            s.id,
            s.full_name,
            s.avatar_url,
            s.is_pro,
            s.mr,
            s.is_visible,
            CASE 
                WHEN s.mr >= 3500 THEN 'Division I'
                WHEN s.mr >= 2500 THEN 'Division II'
                WHEN s.mr >= 1500 THEN 'Division III'
                WHEN s.mr >= 600 THEN 'Division IV'
                ELSE 'Division V'
            END AS div,
            DENSE_RANK() OVER (ORDER BY s.mr DESC, s.id ASC)::int AS rk
        FROM scholar_stats s
    )
    SELECT 
        COALESCE(jsonb_agg(
            jsonb_build_object(
                'rank', rk,
                'id', id,
                'name', full_name,
                'avatar_url', avatar_url,
                'is_pro', is_pro,
                'mastery_rating', mr,
                'division', div,
                'is_user', (id = v_user_id)
            ) ORDER BY rk ASC
        ) FILTER (WHERE rk <= 10 AND is_visible = true), '[]'::jsonb),
        COALESCE(MAX(rk) FILTER (WHERE id = v_user_id), 1),
        COUNT(*)::int
    INTO v_leaderboard, v_my_rank, v_total_scholars
    FROM ranked;

    SELECT EXISTS(
        SELECT 1 FROM jsonb_array_elements(v_leaderboard) elem 
        WHERE (elem->>'id')::uuid = v_user_id
    ) INTO v_user_in_top10;

    WITH week_days AS (
        SELECT 
            generate_series(
                date_trunc('week', CURRENT_DATE)::date,
                (date_trunc('week', CURRENT_DATE) + INTERVAL '6 days')::date,
                INTERVAL '1 day'
            )::date AS d
    )
    SELECT jsonb_agg(
        jsonb_build_object(
            'day', to_char(wd.d, 'Dy'),
            'date', wd.d,
            'active_seconds', COALESCE(t.total_active_seconds, 0),
            'hours', ROUND((COALESCE(t.total_active_seconds, 0)::numeric / 3600.0), 1),
            'is_today', (wd.d = CURRENT_DATE)
        ) ORDER BY wd.d ASC
    )
    INTO v_weekly
    FROM week_days wd
    LEFT JOIN public.user_daily_telemetry t ON t.user_id = v_user_id AND t.date = wd.d;

    RETURN jsonb_build_object(
        'mastery_rating', v_mastery_rating,
        'division', v_division,
        'current_streak', v_current_streak,
        'longest_streak', v_longest_streak,
        'study_hours', ROUND((v_study_mins::numeric / 60.0), 1),
        'my_standing', jsonb_build_object(
            'rank', v_my_rank,
            'name', v_my_name,
            'avatar_url', v_my_avatar,
            'is_pro', v_is_pro,
            'mastery_rating', v_mastery_rating,
            'division', v_division,
            'total_scholars', v_total_scholars,
            'is_top10', v_user_in_top10,
            'is_hidden', (NOT v_show_on_leaderboard)
        ),
        'leaderboard', v_leaderboard,
        'weekly_velocity', COALESCE(v_weekly, '[]'::jsonb)
    );
END;


-- Function: get_peer_questions

BEGIN
    RETURN QUERY
    SELECT pq.id, pq.title, pq.body, pq.course_tag, pq.created_at,
           pq.user_id AS asker_id, p.full_name AS asker_name, p.avatar_url AS asker_avatar,
           COALESCE(p.is_pro, false) AS asker_is_pro,
           pq.replies_count
    FROM public.peer_questions pq
    JOIN public.profiles p ON p.id = pq.user_id
    ORDER BY pq.created_at DESC
    LIMIT 50;
END;


-- Function: claim_referral_milestone

DECLARE
    v_user_id uuid := auth.uid();
    v_completed_count int := 0;
    v_key text;
    v_duration interval;
    v_duration_name text;
    v_new_expires_at timestamptz;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_tier NOT IN (3, 7, 15) THEN
        RAISE EXCEPTION 'Invalid milestone tier. Must be 3, 7, or 15.';
    END IF;

    -- 1. Validate referral count
    SELECT count(*)::int INTO v_completed_count
    FROM public.referrals
    WHERE referrer_id = v_user_id AND status = 'completed';

    IF v_completed_count < p_tier THEN
        RAISE EXCEPTION 'Milestone not reached. You have % of % verified referrals.', v_completed_count, p_tier;
    END IF;

    -- 2. Idempotency Check
    v_key := 'ref_milestone_tier_' || p_tier::text || '_' || v_user_id::text;
    IF EXISTS (SELECT 1 FROM public.linkoin_transactions WHERE idempotency_key = v_key) THEN
        RAISE EXCEPTION 'Milestone already claimed.';
    END IF;

    -- 3. Determine award duration
    IF p_tier = 3 THEN
        v_duration := INTERVAL '30 days';
        v_duration_name := '1 Month';
    ELSIF p_tier = 7 THEN
        v_duration := INTERVAL '180 days';
        v_duration_name := '1 Semester';
    ELSE
        v_duration := INTERVAL '365 days';
        v_duration_name := '1 Year';
    END IF;

    -- 4. Record milestone claim in ledger
    INSERT INTO public.linkoin_transactions (
        user_id, amount, transaction_type, description, idempotency_key
    ) VALUES (
        v_user_id, 0, 'reward', 'Referral Milestone: ' || v_duration_name || ' Free Gold', v_key
    );

    -- 5. Raise transaction-local bypass flag and extend Pro expiration cumulatively
    PERFORM set_config('linkup.bypass_protect', 'true', true);

    UPDATE public.profiles
    SET is_pro = true,
        pro_expires_at = GREATEST(now(), COALESCE(pro_expires_at, now())) + v_duration,
        updated_at = now()
    WHERE id = v_user_id
    RETURNING pro_expires_at INTO v_new_expires_at;

    PERFORM set_config('linkup.bypass_protect', 'false', true);

    -- 6. Dispatch celebration notification
    INSERT INTO public.notifications (
        user_id, type, title, description, icon, action_data
    ) VALUES (
        v_user_id,
        'reward',
        'Free LinkUp Gold Unlocked! 👑',
        'Congratulations! You referred ' || p_tier || ' verified classmates and unlocked ' || v_duration_name || ' of LinkUp Gold for free!',
        'fa-crown',
        jsonb_build_object('action', 'open_profile')
    );

    RETURN jsonb_build_object(
        'success', true,
        'tier', p_tier,
        'duration', v_duration_name,
        'pro_expires_at', v_new_expires_at
    );
END;


-- Function: get_book_page_blocks

DECLARE
    v_target_book_id uuid := p_book_id;
BEGIN
    -- 1. Auto-resolve book_id from course_code or title if not explicitly passed
    IF v_target_book_id IS NULL AND p_course_code IS NOT NULL THEN
        SELECT b.id INTO v_target_book_id
        FROM books b
        WHERE b.course_code ILIKE ('%' || p_course_code || '%')
           OR b.title ILIKE ('%' || p_course_code || '%')
        ORDER BY b.is_published DESC, b.created_at DESC
        LIMIT 1;
    END IF;

    -- If no book can be identified, return empty
    IF v_target_book_id IS NULL THEN
        RETURN;
    END IF;

    -- 2. Return the exact pages requested
    RETURN QUERY
    SELECT 
        bp.page_number,
        bp.content_json,
        b.id AS book_id,
        b.title AS book_title,
        b.course_code
    FROM book_pages bp
    JOIN books b ON b.id = bp.book_id
    WHERE bp.book_id = v_target_book_id
      AND (p_page_numbers IS NULL OR bp.page_number = ANY(p_page_numbers))
    ORDER BY bp.page_number ASC;
END;


-- Function: get_featured_events

BEGIN
    RETURN QUERY 
    SELECT fe.id, fe.title, fe.body, fe.image_url, fe.tag_text, fe.tag_color, 
           fe.button_text, fe.button_color, fe.action_type, fe.html_content, 
           fe.external_url, fe.app_route, fe.metadata, fe.created_at,
           COALESCE(fe.weight, 10)::integer as weight
    FROM public.featured_events fe
    WHERE fe.is_active = true
    ORDER BY COALESCE(fe.weight, 10) DESC, fe.created_at DESC;
END;


-- Function: calculate_membership_quote

DECLARE
    v_user_id uuid := auth.uid();
    v_config jsonb;
    v_sem_cfg jsonb;
    v_ann_cfg jsonb;
    v_sem_base numeric;
    v_ann_base numeric;
    v_target_plan text;
    v_active_base numeric;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    -- 1. Strictly query backend pricing configuration
    SELECT value INTO v_config FROM public.system_config WHERE key = 'membership_plans';
    IF v_config IS NULL THEN
        RAISE EXCEPTION 'System Configuration Error: "membership_plans" is missing in system_config.';
    END IF;

    v_sem_cfg := v_config->'semester';
    v_ann_cfg := v_config->'annual';

    IF v_sem_cfg IS NULL OR (v_sem_cfg->>'base_price') IS NULL THEN
        RAISE EXCEPTION 'System Configuration Error: Semester plan base_price is not configured in system_config.';
    END IF;

    IF v_ann_cfg IS NULL OR (v_ann_cfg->>'base_price') IS NULL THEN
        RAISE EXCEPTION 'System Configuration Error: Annual plan base_price is not configured in system_config.';
    END IF;

    v_sem_base := (v_sem_cfg->>'base_price')::numeric;
    v_ann_base := (v_ann_cfg->>'base_price')::numeric;

    v_target_plan := LOWER(COALESCE(p_plan, 'annual'));
    IF v_target_plan = 'semester' THEN
        v_active_base := v_sem_base;
    ELSE
        v_active_base := v_ann_base;
    END IF;

    -- Return strictly server-backed prices without hardcoded numbers
    RETURN jsonb_build_object(
        'plans', jsonb_build_object(
            'semester', jsonb_build_object(
                'plan', 'semester',
                'title', COALESCE(v_sem_cfg->>'title', 'Semester Pass'),
                'period', COALESCE(v_sem_cfg->>'period', 'Single semester'),
                'base_price', v_sem_base,
                'discount_amount', 0,
                'final_price', v_sem_base,
                'credits_applied', 0
            ),
            'annual', jsonb_build_object(
                'plan', 'annual',
                'title', COALESCE(v_ann_cfg->>'title', 'Annual Pass'),
                'period', COALESCE(v_ann_cfg->>'period', 'Full academic year'),
                'base_price', v_ann_base,
                'discount_amount', 0,
                'final_price', v_ann_base,
                'credits_applied', 0,
                'savings_pct', (v_ann_cfg->>'savings_pct')::integer
            )
        ),
        'base_price', v_active_base,
        'discount_amount', 0,
        'final_price', v_active_base,
        'credits_applied', 0
    );
END;


-- Function: consume_miron_credits

DECLARE
    v_user_id uuid;
    v_is_pro boolean;
    v_pro_expires_at timestamptz;
    v_balance integer;
BEGIN
    -- Strict Identity Boundary: If an authenticated client calls this, they CANNOT pass someone else's UUID!
    IF auth.role() = 'authenticated' THEN
        IF p_user_id IS NOT NULL AND p_user_id != auth.uid() THEN
            RAISE EXCEPTION 'Access Denied: You cannot spend another student''s credits.';
        END IF;
        v_user_id := auth.uid();
    ELSE
        -- service_role / internal Edge Function execution
        v_user_id := COALESCE(p_user_id, auth.uid());
    END IF;

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Lock the user's row to prevent concurrent race conditions
    SELECT is_pro, pro_expires_at, COALESCE(linkoin_balance, 0)
    INTO v_is_pro, v_pro_expires_at, v_balance
    FROM public.profiles
    WHERE id = v_user_id
    FOR UPDATE;

    -- Premium Pass Holder (Unlimited Access)
    IF v_is_pro = true AND (v_pro_expires_at IS NULL OR v_pro_expires_at > now()) THEN
        RETURN true;
    END IF;

    -- Enforce Credit Balance
    IF v_balance < p_cost THEN
        RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
    END IF;

    -- Record the burn in the ledger
    INSERT INTO public.linkoin_transactions (
        user_id, 
        amount, 
        transaction_type, 
        description, 
        idempotency_key
    ) VALUES (
        v_user_id, 
        -p_cost, 
        'burn', 
        'Miron AI Usage', 
        'miron_burn_' || extract(epoch from now())::text || '_' || gen_random_uuid()
    );

    RETURN true;
END;


-- Function: get_gemini_ladder_state

  SELECT jsonb_build_object(
    'config', (SELECT to_jsonb(c) - 'id' - 'updated_at' FROM public.gemini_mode_config c WHERE c.id = 1),
    'models', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'model_id', l.model_id,
          'power_rank', l.power_rank,
          'tier', l.tier,
          'needs_non_selective', l.needs_non_selective,
          'cooldown_until', l.cooldown_until,
          'recent_attempts', st.recent_attempts,
          'recent_successes', st.recent_successes,
          'tod_attempts', st.tod_attempts,
          'tod_successes', st.tod_successes,
          'tod_ttft_ms', st.tod_ttft_ms,
          'all_attempts', st.all_attempts,
          'all_successes', st.all_successes
        ) ORDER BY l.power_rank
      )
      FROM public.gemini_model_ladder l
      CROSS JOIN LATERAL (
        SELECT
          COALESCE(SUM(s.attempts)  FILTER (WHERE s.bucket >= now() - interval '30 minutes'), 0) AS recent_attempts,
          COALESCE(SUM(s.successes) FILTER (WHERE s.bucket >= now() - interval '30 minutes'), 0) AS recent_successes,
          COALESCE(SUM(s.attempts)  FILTER (WHERE EXTRACT(hour FROM s.bucket AT TIME ZONE 'UTC') = EXTRACT(hour FROM now() AT TIME ZONE 'UTC')), 0) AS tod_attempts,
          COALESCE(SUM(s.successes) FILTER (WHERE EXTRACT(hour FROM s.bucket AT TIME ZONE 'UTC') = EXTRACT(hour FROM now() AT TIME ZONE 'UTC')), 0) AS tod_successes,
          ROUND(
            SUM(s.ttft_sum_ms) FILTER (WHERE EXTRACT(hour FROM s.bucket AT TIME ZONE 'UTC') = EXTRACT(hour FROM now() AT TIME ZONE 'UTC'))::numeric
            / NULLIF(SUM(s.successes) FILTER (WHERE EXTRACT(hour FROM s.bucket AT TIME ZONE 'UTC') = EXTRACT(hour FROM now() AT TIME ZONE 'UTC')), 0)
          ) AS tod_ttft_ms,
          COALESCE(SUM(s.attempts), 0)  AS all_attempts,
          COALESCE(SUM(s.successes), 0) AS all_successes
        FROM public.gemini_model_stats s
        WHERE s.model_id = l.model_id AND s.bucket >= now() - interval '14 days'
      ) st
      WHERE l.enabled
    ), '[]'::jsonb)
  );


-- Function: get_visual_notebook_sheets

DECLARE
    v_is_pro boolean := public.is_current_user_pro();
    v_norm_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_lang text := LOWER(TRIM(COALESCE(p_language, 'am')));
BEGIN
    RETURN QUERY
    SELECT
        cvn.id,
        cvn.topic_title,
        CASE WHEN public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro) THEN NULL ELSE cvn.html_body END,
        CASE WHEN public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro) THEN NULL ELSE cvn.scoped_css END,
        cvn.page_number,
        cvn.chapter_number,
        COALESCE(cvn.chapter_title, 'Chapter ' || COALESCE(cvn.chapter_number, 1)::text),
        COALESCE(cvn.section_id, ''),
        COALESCE(cvn.short_title, cvn.topic_title),
        public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro)
    FROM public.course_visual_notebooks cvn
    WHERE UPPER(REGEXP_REPLACE(TRIM(COALESCE(cvn.course_code, '')), '\s+', '_', 'g')) = v_norm_code
      AND LOWER(TRIM(COALESCE(cvn.language, 'am'))) = v_lang
      AND cvn.is_published = true
    ORDER BY cvn.chapter_number ASC, cvn.page_number ASC;
END;


-- Function: get_visual_note_courses

DECLARE
    v_lang text := LOWER(TRIM(COALESCE(p_language, 'am')));
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(item ORDER BY item->>'course_code' ASC), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'course_code', norm.norm_code,
            'title', COALESCE(bk.friendly_name, bk.title, REPLACE(norm.norm_code, '_', ' ')),
            'book_title', bk.title,
            'cover_url', bk.cover_url,
            'icon', COALESCE(bk.icon, 'fa-book-open'),
            'chapter_count', COUNT(DISTINCT norm.chapter_number)::int,
            'sheet_count', COUNT(*)::int,
            'updated_at', MAX(norm.updated_at)
        ) AS item
        FROM (
            SELECT
                UPPER(REGEXP_REPLACE(TRIM(COALESCE(cvn.course_code, '')), '\s+', '_', 'g')) AS norm_code,
                cvn.chapter_number,
                cvn.updated_at
            FROM public.course_visual_notebooks cvn
            WHERE cvn.is_published = true
              AND LOWER(TRIM(COALESCE(cvn.language, 'am'))) = v_lang
        ) norm
        LEFT JOIN LATERAL (
            SELECT b.title, b.friendly_name, b.cover_url, b.icon
            FROM public.books b
            WHERE UPPER(REGEXP_REPLACE(TRIM(COALESCE(b.course_code, '')), '\s+', '_', 'g')) = norm.norm_code
            ORDER BY b.is_published DESC, b.created_at DESC
            LIMIT 1
        ) bk ON true
        GROUP BY norm.norm_code, bk.friendly_name, bk.title, bk.cover_url, bk.icon
    ) sub;

    RETURN v_res;
END;


-- Function: is_amharic_note_page_locked

DECLARE
    v_cfg jsonb;
    v_mode text;
    v_free_pages int;
BEGIN
    IF p_is_pro THEN
        RETURN false;
    END IF;

    SELECT value INTO v_cfg FROM public.system_config WHERE key = 'amharic_notes_gating';
    v_mode := COALESCE(v_cfg->>'mode', 'free_all');
    v_free_pages := COALESCE((v_cfg->>'free_pages_per_chapter')::int, 2);

    IF v_mode = 'free_all' THEN
        RETURN false;
    END IF;

    IF p_page_free_override IS NOT NULL THEN
        RETURN NOT p_page_free_override;
    END IF;

    IF p_chapter_free_override IS NOT NULL THEN
        RETURN NOT p_chapter_free_override;
    END IF;

    IF v_mode = 'chapter_teaser' THEN
        RETURN p_page_number > v_free_pages;
    END IF;

    IF v_mode = 'chapter_1_free' THEN
        RETURN p_chapter_num > 1;
    END IF;

    RETURN false;
END;


-- Function: validate_payment_submission_on_insert

DECLARE
    v_config jsonb;
    v_plan_cfg jsonb;
    v_base_price numeric;
    v_plan_key text;
BEGIN
    IF auth.role() = 'authenticated' THEN
        NEW.user_id := auth.uid();
        NEW.status := 'pending';

        v_plan_key := LOWER(COALESCE(NEW.plan, 'semester'));
        IF v_plan_key NOT IN ('annual', 'semester') THEN
            v_plan_key := 'semester';
        END IF;
        NEW.plan := v_plan_key;

        SELECT value INTO v_config FROM public.system_config WHERE key = 'membership_plans';
        IF v_config IS NULL THEN
            RAISE EXCEPTION 'System Configuration Error: "membership_plans" is not configured.';
        END IF;

        v_plan_cfg := v_config->v_plan_key;
        IF v_plan_cfg IS NULL OR (v_plan_cfg->>'base_price') IS NULL THEN
            RAISE EXCEPTION 'Price configuration for plan "%" is not defined in system_config.', v_plan_key;
        END IF;

        v_base_price := (v_plan_cfg->>'base_price')::numeric;

        NEW.credits_applied := 0;
        NEW.discount_applied := 0;
        NEW.amount := v_base_price;
    END IF;
    RETURN NEW;
END;


-- Function: resolve_verified_phone_login_target

DECLARE
    v_raw text;
    v_normalized text;
    v_prof record;
    v_user record;
    v_is_synthetic boolean;
    v_has_password boolean;
BEGIN
    IF p_phone IS NULL OR trim(p_phone) = '' THEN
        RETURN jsonb_build_object('status', 'MISSING_FIELDS', 'message', 'Phone number is required.');
    END IF;

    -- 1. Phone Normalization (E.164)
    v_raw := regexp_replace(p_phone, '[\s\-()]', '', 'g');
    IF v_raw ~ '^0[79]\d{8}$' THEN
        v_normalized := '+251' || substring(v_raw from 2);
    ELSIF v_raw ~ '^251[79]\d{8}$' THEN
        v_normalized := '+' || v_raw;
    ELSIF v_raw ~ '^[79]\d{8}$' THEN
        v_normalized := '+251' || v_raw;
    ELSIF v_raw ~ '^\+251[79]\d{8}$' THEN
        v_normalized := v_raw;
    ELSE
        v_normalized := v_raw;
    END IF;

    -- 2. Gate 1: Check account existence in profiles
    SELECT id, registered_with_telegram, telegram_id, phone
    INTO v_prof
    FROM public.profiles
    WHERE phone = v_normalized
    LIMIT 1;

    IF v_prof IS NULL THEN
        RETURN jsonb_build_object(
            'status', 'ACCOUNT_NOT_FOUND',
            'message', 'No account found matching this phone number.'
        );
    END IF;

    -- 3. Gate 2: Enforce Telegram Verification
    IF COALESCE(v_prof.registered_with_telegram, false) IS NOT TRUE OR v_prof.telegram_id IS NULL THEN
        RETURN jsonb_build_object(
            'status', 'UNVERIFIED_PHONE',
            'message', 'This phone number has not been verified with Telegram yet. Please log in with your email address, then verify your phone via our Telegram bot to unlock phone login (and claim 50 free credits)!'
        );
    END IF;

    -- 4. Gate 3: User identity resolution in auth.users
    SELECT id, email, encrypted_password
    INTO v_user
    FROM auth.users
    WHERE id = v_prof.id
    LIMIT 1;

    IF v_user IS NULL OR v_user.email IS NULL THEN
        RETURN jsonb_build_object(
            'status', 'NO_EMAIL_ATTACHED',
            'message', 'Account has no email identity attached.'
        );
    END IF;

    v_is_synthetic := v_user.email LIKE '%@linkup.invalid';
    v_has_password := COALESCE(v_user.encrypted_password IS NOT NULL AND v_user.encrypted_password != '', false);

    IF v_is_synthetic AND NOT v_has_password THEN
        RETURN jsonb_build_object(
            'status', 'SYNTHETIC_NO_PASSWORD',
            'message', 'This account was created via Telegram and has no password configured yet. Please tap ''Log in with Telegram'' below to sign in.'
        );
    END IF;

    -- 5. All Gates Passed: Return email securely to service_role caller
    RETURN jsonb_build_object(
        'status', 'OK',
        'email', v_user.email
    );
END;


-- Function: toggle_course_note_request

DECLARE
    v_user_id uuid := auth.uid();
    v_code text := UPPER(TRIM(p_course_code));
    v_lang text := LOWER(TRIM(p_language));
    v_count int;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required to vote.';
    END IF;

    -- Insert the vote (Ignores if they already voted to prevent duplicate spam)
    INSERT INTO public.course_note_requests (user_id, course_code, language)
    VALUES (v_user_id, v_code, v_lang)
    ON CONFLICT (user_id, course_code, language) DO NOTHING;

    -- Tally the fresh total
    SELECT count(*)::int INTO v_count
    FROM public.course_note_requests
    WHERE UPPER(TRIM(course_code)) = v_code AND LOWER(TRIM(language)) = v_lang;

    RETURN jsonb_build_object(
        'count', COALESCE(v_count, 0),
        'has_voted', true
    );
END;


-- Function: get_user_weaknesses

BEGIN
    RETURN QUERY
    SELECT 
        uqa.course_code,
        uqa.topic_tag,
        COUNT(*) AS total_attempts,
        COUNT(*) FILTER (WHERE uqa.is_correct = true) AS correct_attempts,
        ROUND((COUNT(*) FILTER (WHERE uqa.is_correct = true) * 100.0) / COUNT(*), 2) AS accuracy_percentage
    FROM public.user_question_attempts uqa
    WHERE uqa.user_id = p_user_id
      AND uqa.attempted_at >= NOW() - INTERVAL '30 days'
    GROUP BY uqa.course_code, uqa.topic_tag
    ORDER BY accuracy_percentage ASC, total_attempts DESC;
END;


-- Function: get_public_profiles

BEGIN
    RETURN QUERY
    SELECT 
        p.id, 
        p.full_name, 
        p.avatar_url, 
        p.username, 
        p.department, 
        p.level, 
        COALESCE(p.is_pro, false) AS is_pro
    FROM public.profiles p
    WHERE p.id = ANY(user_ids);
END;


-- Function: get_course_note_request_status

DECLARE
    v_count int;
    v_has_voted boolean := false;
    v_user_id uuid := auth.uid();
    v_code text := UPPER(TRIM(p_course_code));
    v_lang text := LOWER(TRIM(p_language));
BEGIN
    SELECT count(*)::int INTO v_count
    FROM public.course_note_requests
    WHERE UPPER(TRIM(course_code)) = v_code AND LOWER(TRIM(language)) = v_lang;

    IF v_user_id IS NOT NULL THEN
        SELECT EXISTS (
            SELECT 1 FROM public.course_note_requests
            WHERE UPPER(TRIM(course_code)) = v_code 
              AND LOWER(TRIM(language)) = v_lang
              AND user_id = v_user_id
        ) INTO v_has_voted;
    END IF;

    RETURN jsonb_build_object(
        'count', COALESCE(v_count, 0),
        'has_voted', v_has_voted
    );
END;


-- Function: get_user_profile_public

DECLARE
    res jsonb;
BEGIN
    SELECT jsonb_build_object(
        'id', p.id,
        'full_name', p.full_name,
        'username', p.username,
        'avatar_url', p.avatar_url,
        'department', p.department,
        'level', p.level,
        'bio', p.bio,
        'is_pro', COALESCE(p.is_pro, false)
    ) INTO res
    FROM public.profiles p
    WHERE p.id = target_user_id;
    
    RETURN res;
END;


-- Function: admin_broadcast_notification

DECLARE
    v_count int;
BEGIN
    -- Strict security: Only the backend service_role key can fire global broadcasts
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Access Denied: Only system administrators can broadcast notifications.';
    END IF;

    -- High-speed fan-out insert using PostgreSQL SELECT
    INSERT INTO public.notifications (user_id, title, description, type, icon, action_data)
    SELECT 
        id, 
        p_title, 
        p_description, 
        p_type, 
        p_icon, 
        p_action_data
    FROM public.profiles
    WHERE (p_target_university_id IS NULL OR university_id = p_target_university_id)
      AND (p_target_department IS NULL OR department = p_target_department);

    GET DIAGNOSTICS v_count = ROW_COUNT;
    
    RETURN jsonb_build_object(
        'success', true, 
        'users_notified', v_count,
        'timestamp', now()
    );
END;


-- Function: cooldown_groq_api_key

BEGIN
    UPDATE api_keys
    SET cooldown_until = NOW() + (p_seconds || ' seconds')::interval
    WHERE id = p_id;
END;


-- Function: lease_groq_api_key

DECLARE
    selected_id bigint;
BEGIN
    SELECT k.id INTO selected_id
    FROM api_keys k
    WHERE k.service = 'groq'
      AND k.is_active = true
      AND (k.cooldown_until IS NULL OR k.cooldown_until <= NOW())
    ORDER BY k.last_used_at ASC NULLS FIRST
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF selected_id IS NOT NULL THEN
        UPDATE api_keys AS ak
        SET last_used_at = NOW()
        WHERE ak.id = selected_id;

        RETURN QUERY 
        SELECT k.id, k.api_key
        FROM api_keys k
        WHERE k.id = selected_id;
    END IF;
END;


-- Function: get_and_lock_pending_pages

DECLARE
    target_ids UUID[];
BEGIN
    -- Select pending IDs where pdf_name matches and page_number > page_offset, locking them
    SELECT array_agg(id) INTO target_ids
    FROM (
        SELECT id 
        FROM public.book_progress 
        WHERE status = 'pending' 
          AND pdf_name = target_pdf_name
          AND page_number > page_offset
        ORDER BY page_number ASC 
        LIMIT limit_count
        FOR UPDATE SKIP LOCKED
    ) sub;

    IF target_ids IS NOT NULL THEN
        -- Update state to processing
        UPDATE public.book_progress
        SET status = 'processing', updated_at = now()
        WHERE id = ANY(target_ids);

        RETURN QUERY 
        SELECT page_number 
        FROM public.book_progress 
        WHERE id = ANY(target_ids)
        ORDER BY page_number ASC;
    END IF;
END;


-- Function: get_and_lock_asset_uploads

BEGIN
    RETURN QUERY
    WITH candidate_items AS (
        SELECT id, file_path
        FROM public.asset_upload_queue
        WHERE zip_name = p_zip_name
          AND status = 'pending'
        ORDER BY id ASC
        LIMIT p_limit
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.asset_upload_queue q
    SET 
        status = 'processing',
        updated_at = timezone('utc'::text, now())
    FROM candidate_items c
    WHERE q.id = c.id
    RETURNING q.id AS locked_id, q.file_path AS locked_file_path;
END;


-- Function: get_compiled_book

DECLARE
    v_book_id uuid;
    v_prefix text;
    v_folder text;
    v_result jsonb;
BEGIN
    -- Match by ID, Title, Course Code, or Friendly Name (with or without .pdf)
    SELECT 
        b.id, 
        coalesce(b.prefix, b.category, b.title)
    INTO v_book_id, v_folder
    FROM public.books b
    WHERE b.id::text = target_pdf
       OR b.title ILIKE target_pdf
       OR b.title ILIKE replace(target_pdf, '.pdf', '')
       OR (b.title || '.pdf') ILIKE target_pdf
       OR b.friendly_name ILIKE target_pdf
       OR b.course_code ILIKE target_pdf
       OR replace(b.course_code, ' ', '_') ILIKE target_pdf
    LIMIT 1;

    -- Return empty if no book found
    IF v_book_id IS NULL THEN
        RETURN '{}'::jsonb;
    END IF;

    -- Determine asset storage prefix
    IF base_storage_url IS NOT NULL AND base_storage_url <> '' THEN
        v_prefix := rtrim(base_storage_url, '/') || '/' || v_folder || '/';
    ELSE
        v_prefix := '/storage/v1/object/public/book-assets/' || v_folder || '/';
    END IF;

    -- Compile pages into the { "page-1": { "content": [...] }, ... } format expected by the frontend
    SELECT coalesce(
        jsonb_object_agg(sub.page_key, sub.page_data),
        '{}'::jsonb
    )
    INTO v_result
    FROM (
        SELECT 
            coalesce(nullif(bp.page_key, ''), 'page-' || bp.page_number) AS page_key,
            CASE 
                -- When content_json is an array of page blocks
                WHEN jsonb_typeof(cleaned.c_json) = 'array' THEN
                    jsonb_build_object(
                        'content', cleaned.c_json,
                        'page', bp.page_number,
                        'manual_flag', nullif(bp.manual_flag, '')
                    )
                -- When content_json is already wrapped with a content key
                WHEN jsonb_typeof(cleaned.c_json) = 'object' AND cleaned.c_json ? 'content' THEN
                    cleaned.c_json || jsonb_build_object(
                        'page', bp.page_number,
                        'manual_flag', coalesce(nullif(bp.manual_flag, ''), cleaned.c_json->>'manual_flag')
                    )
                -- Fallback wrap
                ELSE
                    jsonb_build_object(
                        'content', jsonb_build_array(cleaned.c_json),
                        'page', bp.page_number,
                        'manual_flag', nullif(bp.manual_flag, '')
                    )
            END AS page_data
        FROM public.book_pages bp
        CROSS JOIN LATERAL (
            SELECT replace(bp.content_json::text, 'assets/', v_prefix)::jsonb AS c_json
        ) cleaned
        WHERE bp.book_id = v_book_id
        ORDER BY bp.page_number ASC
    ) sub;

    RETURN v_result;
END;


-- Function: get_miron_boot_context

DECLARE
    res_working JSONB;
    res_semantic JSONB;
    res_proc_catalog JSONB;
    res_ep_catalog JSONB;
    res_sessions JSONB;
BEGIN
    DELETE FROM public.miron_memories
    WHERE memory_type = 'working' AND expires_at IS NOT NULL AND expires_at < NOW();

    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO res_working
    FROM (
        SELECT id, title, content, tags, importance, pinned, updated_at
        FROM public.miron_memories
        WHERE memory_type = 'working'
        ORDER BY pinned DESC, updated_at DESC
        LIMIT 12
    ) t;

    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO res_semantic
    FROM (
        SELECT id, title, content, tags, importance, pinned, use_count, updated_at
        FROM public.miron_memories
        WHERE memory_type = 'semantic'
        ORDER BY pinned DESC, importance DESC, updated_at DESC
        LIMIT 35
    ) t;

    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO res_proc_catalog
    FROM (
        SELECT id, title, tags, use_count, importance, pinned
        FROM public.miron_memories
        WHERE memory_type = 'procedural'
        ORDER BY pinned DESC, use_count DESC, importance DESC, updated_at DESC
        LIMIT 40
    ) t;

    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO res_ep_catalog
    FROM (
        SELECT id, title, tags, importance, created_at
        FROM public.miron_memories
        WHERE memory_type = 'episodic'
        ORDER BY pinned DESC, created_at DESC
        LIMIT 25
    ) t;

    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO res_sessions
    FROM (
        SELECT id, started_at, ended_at, rolling_summary, completed_actions, open_loops, turn_count
        FROM public.miron_sessions
        WHERE COALESCE(rolling_summary, '') <> ''
        ORDER BY started_at DESC
        LIMIT 3
    ) t;

    RETURN jsonb_build_object(
        'working', res_working,
        'semantic', res_semantic,
        'procedural_catalog', res_proc_catalog,
        'episodic_catalog', res_ep_catalog,
        'recent_sessions', res_sessions
    );
END;


-- Function: claim_miron_bridge_job

declare
  v_job public.miron_bridge_jobs;
begin
  select *
    into v_job
    from public.miron_bridge_jobs
   where status = 'queued'
     and created_at >= now() - interval '30 seconds'
     and (preferred_worker_id is null or preferred_worker_id = p_worker_id or created_at < now() - interval '2 seconds')
   order by
     case when preferred_worker_id = p_worker_id then 0 else 1 end,
     created_at asc
   for update skip locked
   limit 1;

  if v_job.id is null then
    return null;
  end if;

  update public.miron_bridge_jobs
     set status = 'claimed',
         worker_id = p_worker_id,
         claimed_at = now()
   where id = v_job.id
   returning * into v_job;

  return v_job;
end;


-- Function: upsert_miron_bridge_worker

begin
  insert into public.miron_bridge_workers (
    worker_id, label, profile_id, status, max_slots, active_slots, sticky_threads, last_heartbeat_at
  )
  values (
    p_worker_id, p_label, p_profile_id, p_status, greatest(1, p_max_slots), greatest(0, p_active_slots), coalesce(p_sticky_threads, '[]'::jsonb), now()
  )
  on conflict (worker_id) do update
    set label = excluded.label,
        profile_id = excluded.profile_id,
        status = excluded.status,
        max_slots = excluded.max_slots,
        active_slots = excluded.active_slots,
        sticky_threads = excluded.sticky_threads,
        last_heartbeat_at = now();
end;


-- Function: bridge_worker_heartbeat

declare
  v_expected text;
begin
  select worker_secret into v_expected from public.miron_bridge_config where id = 1;
  if coalesce(v_expected, '') = '' or p_secret is distinct from v_expected then
    raise exception 'UNAUTHORIZED_WORKER' using errcode = '42501';
  end if;
  perform public.upsert_miron_bridge_worker(
    p_worker_id, p_label, p_profile_id, p_status, p_max_slots, p_active_slots, p_sticky_threads
  );
end;


-- Function: touch_miron_memory

BEGIN
    UPDATE public.miron_memories
    SET use_count = use_count + 1,
        last_used_at = NOW()
    WHERE id = p_id;
END;


-- Function: bridge_claim_job

declare
  v_expected text;
begin
  select worker_secret into v_expected from public.miron_bridge_config where id = 1;
  if coalesce(v_expected, '') = '' or p_secret is distinct from v_expected then
    raise exception 'UNAUTHORIZED_WORKER' using errcode = '42501';
  end if;
  return public.claim_miron_bridge_job(p_worker_id);
end;


-- Function: get_user_course_positions

BEGIN
    RETURN QUERY
    SELECT 
        ucp.book_id,
        b.title AS book_title,
        COALESCE(ucp.course_code, b.course_code) AS course_code,
        ucp.current_page,
        ucp.furthest_page,
        ucp.chapter_title,
        ucp.section_title,
        ucp.reading_seconds,
        ucp.completion_pct,
        ucp.last_read_at
    FROM public.user_course_progress ucp
    JOIN public.books b ON ucp.book_id = b.id
    WHERE ucp.user_id = p_user_id
    ORDER BY ucp.last_read_at DESC;
END;


-- Function: get_payment_methods

DECLARE
    v_val JSONB;
BEGIN
    SELECT value INTO v_val FROM public.system_config WHERE key = 'payment_methods';
    RETURN COALESCE(v_val, '{}'::jsonb);
END;


-- Function: record_telemetry_flush

DECLARE
    v_user_id UUID := auth.uid();
    v_date DATE := CURRENT_DATE;
    -- Clamp single flush to max 60 seconds (prevents wake-up time-warp)
    v_dur INT := LEAST(GREATEST(p_duration_seconds, 0), 60);
    v_act INT := GREATEST(p_interactions, 0);
    
    v_book_id UUID;
    v_course_code TEXT;
    v_current_page INT;
    v_chapter_title TEXT;
    v_section_title TEXT;
    v_total_pages INT;
    v_completion_pct NUMERIC(5, 2) := 0.00;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'reason', 'unauthenticated');
    END IF;

    -- 1. Daily Roll-up Telemetry update (enforce 16h = 57,600s daily ceiling)
    INSERT INTO public.user_daily_telemetry (
        user_id, date, total_active_seconds,
        time_exam_seconds, time_books_seconds, time_miron_seconds,
        time_connect_seconds, time_discover_seconds, time_home_seconds,
        total_interactions, updated_at
    ) VALUES (
        v_user_id, v_date, v_dur,
        CASE WHEN p_feature = 'exam' THEN v_dur ELSE 0 END,
        CASE WHEN p_feature = 'books' THEN v_dur ELSE 0 END,
        CASE WHEN p_feature = 'miron' THEN v_dur ELSE 0 END,
        CASE WHEN p_feature = 'connect' THEN v_dur ELSE 0 END,
        CASE WHEN p_feature = 'discover' THEN v_dur ELSE 0 END,
        CASE WHEN p_feature = 'home' THEN v_dur ELSE 0 END,
        v_act, NOW()
    )
    ON CONFLICT (user_id, date) DO UPDATE SET
        total_active_seconds = LEAST(57600, user_daily_telemetry.total_active_seconds + EXCLUDED.total_active_seconds),
        time_exam_seconds = LEAST(57600, user_daily_telemetry.time_exam_seconds + EXCLUDED.time_exam_seconds),
        time_books_seconds = LEAST(57600, user_daily_telemetry.time_books_seconds + EXCLUDED.time_books_seconds),
        time_miron_seconds = LEAST(57600, user_daily_telemetry.time_miron_seconds + EXCLUDED.time_miron_seconds),
        time_connect_seconds = LEAST(57600, user_daily_telemetry.time_connect_seconds + EXCLUDED.time_connect_seconds),
        time_discover_seconds = LEAST(57600, user_daily_telemetry.time_discover_seconds + EXCLUDED.time_discover_seconds),
        time_home_seconds = LEAST(57600, user_daily_telemetry.time_home_seconds + EXCLUDED.time_home_seconds),
        total_interactions = user_daily_telemetry.total_interactions + EXCLUDED.total_interactions,
        updated_at = NOW();

    -- 2. Upsert Course Position & Progress Ledger if book context is provided
    IF p_book_context IS NOT NULL AND (p_book_context->>'book_id') IS NOT NULL THEN
        v_book_id := (p_book_context->>'book_id')::UUID;
        v_course_code := p_book_context->>'course_code';
        v_current_page := COALESCE((p_book_context->>'current_page')::INT, 1);
        v_chapter_title := p_book_context->>'chapter_title';
        v_section_title := p_book_context->>'section_title';
        v_total_pages := COALESCE((p_book_context->>'total_pages')::INT, 1);

        IF v_total_pages > 0 THEN
            v_completion_pct := ROUND(LEAST(100.0, (v_current_page::NUMERIC / v_total_pages::NUMERIC) * 100.0), 2);
        END IF;

        INSERT INTO public.user_course_progress (
            user_id, book_id, course_code,
            current_page, furthest_page,
            chapter_title, section_title,
            reading_seconds, completion_pct,
            last_read_at, updated_at
        ) VALUES (
            v_user_id, v_book_id, v_course_code,
            v_current_page, v_current_page,
            v_chapter_title, v_section_title,
            v_dur, v_completion_pct,
            NOW(), NOW()
        )
        ON CONFLICT (user_id, book_id) DO UPDATE SET
            course_code = COALESCE(EXCLUDED.course_code, user_course_progress.course_code),
            current_page = EXCLUDED.current_page,
            furthest_page = GREATEST(user_course_progress.furthest_page, EXCLUDED.current_page),
            chapter_title = COALESCE(EXCLUDED.chapter_title, user_course_progress.chapter_title),
            section_title = COALESCE(EXCLUDED.section_title, user_course_progress.section_title),
            reading_seconds = user_course_progress.reading_seconds + v_dur,
            completion_pct = GREATEST(user_course_progress.completion_pct, EXCLUDED.completion_pct),
            last_read_at = NOW(),
            updated_at = NOW();
    END IF;

    RETURN jsonb_build_object('success', true);
END;


-- Function: touch_cheat_sheet_updated_at

BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;


-- Function: norm_study_course_code

  SELECT UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_code, '')), '\s+', '_', 'g'));


-- Function: is_current_user_pro

DECLARE
    v_is_pro boolean := false;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;
    SELECT COALESCE(p.is_pro, false)
    INTO v_is_pro
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.pro_expires_at IS NULL OR p.pro_expires_at > now());
    RETURN COALESCE(v_is_pro, false);
END;


-- Function: get_user_conversations

BEGIN
  RETURN QUERY
  SELECT 
    c.id as conversation_id,
    c.type::text,
    c.title,
    c.avatar_url,
    COALESCE(c.last_message_at, c.created_at) as last_message_at,
    (
        SELECT CASE 
                 WHEN COALESCE(m.text, '') != '' THEN m.text 
                 WHEN m.attachments IS NOT NULL AND jsonb_typeof(m.attachments) = 'array' AND jsonb_array_length(m.attachments) > 0 THEN
                   CASE 
                     WHEN m.attachments->0->>'type' = 'poll' THEN '📊 Poll' 
                     WHEN m.attachments->0->>'type' LIKE 'image/%' THEN '📷 Photo'
                     WHEN m.attachments->0->>'type' LIKE 'video/%' THEN '🎥 Video'
                     WHEN m.attachments->0->>'type' LIKE 'audio/%' THEN '🎵 Audio'
                     ELSE '📎 ' || COALESCE(m.attachments->0->>'name', 'File')
                   END
                 ELSE '' 
               END 
        FROM public.messages m 
        WHERE m.conversation_id = c.id 
        ORDER BY m.created_at DESC 
        LIMIT 1
    ) as last_message_text,
    (
        SELECT count(*) 
        FROM public.messages m2 
        WHERE m2.conversation_id = c.id 
          AND m2.sender_id != req_user_id 
          AND m2.created_at > cm.last_read_at
    ) as unread_count,
    (
        SELECT p.full_name 
        FROM public.conversation_members cm2 
        JOIN public.profiles p ON p.id = cm2.user_id 
        WHERE cm2.conversation_id = c.id AND cm2.user_id != req_user_id 
        LIMIT 1
    ) as other_user_name,
    (
        SELECT p.avatar_url 
        FROM public.conversation_members cm2 
        JOIN public.profiles p ON p.id = cm2.user_id 
        WHERE cm2.conversation_id = c.id AND cm2.user_id != req_user_id 
        LIMIT 1
    ) as other_user_avatar,
    (
        SELECT p.id 
        FROM public.conversation_members cm2 
        JOIN public.profiles p ON p.id = cm2.user_id 
        WHERE cm2.conversation_id = c.id AND cm2.user_id != req_user_id 
        LIMIT 1
    ) as other_user_id,
    (
        SELECT p.last_seen_at 
        FROM public.conversation_members cm2 
        JOIN public.profiles p ON p.id = cm2.user_id 
        WHERE cm2.conversation_id = c.id AND cm2.user_id != req_user_id 
        LIMIT 1
    ) as other_user_last_seen,
    COALESCE(c.metadata, '{}'::jsonb) as metadata
  FROM public.conversations c
  JOIN public.conversation_members cm ON c.id = cm.conversation_id
  WHERE cm.user_id = req_user_id
  ORDER BY COALESCE(c.last_message_at, c.created_at) DESC NULLS LAST;
END;


-- Function: get_my_active_devices

DECLARE
    v_res JSONB;
BEGIN
    SELECT jsonb_agg(jsonb_build_object(
        'device_type', device_type,
        'device_name', device_name,
        'is_primary', is_primary,
        'last_active_at', last_active_at
    ) ORDER BY is_primary DESC, last_active_at DESC)
    INTO v_res
    FROM public.user_device_seats
    WHERE user_id = auth.uid();

    RETURN COALESCE(v_res, '[]'::jsonb);
END;


-- Function: batch_rebuild_content_links

DECLARE
    v_course text := CASE WHEN p_course_code IS NULL OR TRIM(p_course_code) = '' THEN NULL ELSE public.norm_study_course_code(p_course_code) END;
    v_k integer := GREATEST(4, LEAST(COALESCE(p_top_k, 24), 60));
    v_targets uuid[];
    v_links_written integer := 0;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Access Denied: service_role required.';
    END IF;

    IF p_item_ids IS NOT NULL AND array_length(p_item_ids, 1) > 0 THEN
        SELECT array_agg(sci.id)
        INTO v_targets
        FROM public.study_content_items sci
        WHERE sci.id = ANY(p_item_ids)
          AND sci.is_active = true;
    ELSE
        SELECT array_agg(sci.id)
        INTO v_targets
        FROM public.study_content_items sci
        WHERE sci.is_active = true
          AND (v_course IS NULL OR sci.course_code = v_course);
    END IF;

    IF v_targets IS NULL OR array_length(v_targets, 1) IS NULL THEN
        RETURN jsonb_build_object('targets', 0, 'links_written', 0);
    END IF;

    DELETE FROM public.study_content_links scl
    WHERE scl.from_item_id = ANY(v_targets);

    -- Split candidate generation so Postgres uses course btree + HNSW indexes instead of an OR cross-join
    WITH target_items AS (
        SELECT a.*
        FROM public.study_content_items a
        WHERE a.id = ANY(v_targets)
          AND a.is_active = true
    ),
    candidate_pairs AS (
        -- 1. Top semantic neighbors inside the same course (fast HNSW or btree)
        SELECT a.id AS from_id, b.id AS to_id
        FROM target_items a
        CROSS JOIN LATERAL (
            SELECT c.id
            FROM public.study_content_items c
            WHERE c.is_active = true
              AND c.id <> a.id
              AND c.course_code = a.course_code
            ORDER BY
              CASE WHEN a.embedding IS NOT NULL AND c.embedding IS NOT NULL THEN (a.embedding <=> c.embedding) ELSE 2.0 END ASC
            LIMIT 45
        ) b
        UNION
        -- 2. Same-chapter neighbors (ensures shared pages/keywords in small chapters always compete)
        SELECT a.id AS from_id, c.id AS to_id
        FROM target_items a
        JOIN public.study_content_items c
          ON c.is_active = true
         AND c.id <> a.id
         AND c.course_code = a.course_code
         AND a.chapter_num IS NOT NULL
         AND c.chapter_num = a.chapter_num
        UNION
        -- 3. Strong cross-course semantic bridges (for future Discovery)
        SELECT a.id AS from_id, x.id AS to_id
        FROM target_items a
        CROSS JOIN LATERAL (
            SELECT c.id
            FROM public.study_content_items c
            WHERE a.embedding IS NOT NULL
              AND c.embedding IS NOT NULL
              AND c.is_active = true
              AND c.id <> a.id
              AND c.course_code <> a.course_code
            ORDER BY (a.embedding <=> c.embedding) ASC
            LIMIT 8
        ) x
        JOIN public.study_content_items c2 ON c2.id = x.id
        WHERE (1.0 - (a.embedding <=> c2.embedding)) >= 0.76
    ),
    scored AS (
        SELECT
            a.id AS from_item_id,
            b.id AS to_item_id,
            CASE
                WHEN a.embedding IS NOT NULL AND b.embedding IS NOT NULL
                THEN GREATEST(0.0, LEAST(1.0, (1.0 - (a.embedding <=> b.embedding))))::real
                ELSE NULL
            END AS sem,
            CASE
                WHEN cardinality(a.book_pages) > 0 AND cardinality(b.book_pages) > 0
                THEN LEAST(1.0, (
                    SELECT count(*)::float
                    FROM (SELECT unnest(a.book_pages) INTERSECT SELECT unnest(b.book_pages)) ip
                ) / GREATEST(1, LEAST(cardinality(a.book_pages), cardinality(b.book_pages))))::real
                ELSE NULL
            END AS pg,
            CASE
                WHEN cardinality(a.keywords) > 0 AND cardinality(b.keywords) > 0
                THEN LEAST(1.0, (
                    SELECT count(*)::float
                    FROM (SELECT unnest(a.keywords) INTERSECT SELECT unnest(b.keywords)) ik
                ) / GREATEST(1, LEAST(cardinality(a.keywords), cardinality(b.keywords))))::real
                ELSE NULL
            END AS kw,
            CASE
                WHEN a.course_code = b.course_code
                     AND a.chapter_num IS NOT NULL AND a.chapter_num = b.chapter_num
                     AND NULLIF(a.section_tag, '') IS NOT NULL AND NULLIF(b.section_tag, '') IS NOT NULL
                     AND (
                         a.section_tag = b.section_tag
                         OR a.section_tag LIKE b.section_tag || '.%'
                         OR b.section_tag LIKE a.section_tag || '.%'
                     )
                THEN 1.0::real
                WHEN a.course_code = b.course_code
                     AND a.chapter_num IS NOT NULL AND a.chapter_num = b.chapter_num
                THEN 0.65::real
                WHEN a.course_code = b.course_code
                THEN 0.25::real
                ELSE 0.0::real
            END AS st,
            (a.course_code = b.course_code) AS same_course,
            (a.chapter_num IS NOT NULL AND a.chapter_num = b.chapter_num) AS same_chapter
        FROM candidate_pairs cp
        JOIN target_items a ON a.id = cp.from_id
        JOIN public.study_content_items b ON b.id = cp.to_id
    ),
    weighted AS (
        SELECT
            s.from_item_id,
            s.to_item_id,
            COALESCE(s.sem, 0)::real AS semantic_score,
            COALESCE(s.pg, 0)::real AS page_score,
            COALESCE(s.kw, 0)::real AS keyword_score,
            s.st AS structure_score,
            (
                (COALESCE(s.sem, 0) * CASE WHEN s.sem IS NOT NULL THEN 0.50 ELSE 0.0 END) +
                (COALESCE(s.pg, 0)  * CASE WHEN s.pg  IS NOT NULL THEN 0.22 ELSE 0.0 END) +
                (COALESCE(s.kw, 0)  * CASE WHEN s.kw  IS NOT NULL THEN 0.13 ELSE 0.0 END) +
                (s.st * 0.15)
            ) / GREATEST(0.15,
                (CASE WHEN s.sem IS NOT NULL THEN 0.50 ELSE 0.0 END) +
                (CASE WHEN s.pg  IS NOT NULL THEN 0.22 ELSE 0.0 END) +
                (CASE WHEN s.kw  IS NOT NULL THEN 0.13 ELSE 0.0 END) +
                0.15
            ) AS final_score,
            jsonb_strip_nulls(jsonb_build_array(
                CASE WHEN COALESCE(s.sem, 0) >= 0.68 THEN 'semantic_match' END,
                CASE WHEN COALESCE(s.pg, 0)  > 0.0   THEN 'shared_pages'   END,
                CASE WHEN COALESCE(s.kw, 0)  >= 0.2  THEN 'shared_keywords' END,
                CASE WHEN s.same_chapter             THEN 'same_chapter'   END,
                CASE WHEN s.st >= 1.0                THEN 'same_section'   END,
                CASE WHEN NOT s.same_course          THEN 'cross_course'   END
            )) AS reasons
        FROM scored s
    ),
    ranked AS (
        SELECT
            w.*,
            row_number() OVER (PARTITION BY w.from_item_id ORDER BY w.final_score DESC, w.to_item_id ASC) AS rn
        FROM weighted w
        WHERE w.final_score >= 0.12
    )
    INSERT INTO public.study_content_links (
        from_item_id, to_item_id, score,
        semantic_score, page_score, keyword_score, structure_score,
        reasons, updated_at
    )
    SELECT
        r.from_item_id, r.to_item_id,
        ROUND(LEAST(1.0, GREATEST(0.0, r.final_score))::numeric, 4)::real,
        ROUND(r.semantic_score::numeric, 4)::real,
        ROUND(r.page_score::numeric, 4)::real,
        ROUND(r.keyword_score::numeric, 4)::real,
        ROUND(r.structure_score::numeric, 4)::real,
        r.reasons,
        now()
    FROM ranked r
    WHERE r.rn <= v_k;

    GET DIAGNOSTICS v_links_written = ROW_COUNT;

    RETURN jsonb_build_object(
        'targets', array_length(v_targets, 1),
        'links_written', v_links_written
    );
END;


-- Function: claim_telegram_verification_reward

DECLARE
    v_user record;
    v_user_key text;
    v_tgid_key text;
    v_phone_key text;
    v_clean_phone text;
BEGIN
    -- 1. Fetch user status and lock row
    SELECT id, registered_with_telegram, telegram_id, phone INTO v_user
    FROM public.profiles
    WHERE id = auth.uid()
    FOR UPDATE;

    IF v_user IS NULL THEN
        RAISE EXCEPTION 'User not found';
    END IF;

    IF v_user.registered_with_telegram IS NOT TRUE OR v_user.telegram_id IS NULL THEN
        RAISE EXCEPTION 'You must verify your Telegram account first.';
    END IF;

    -- 2. Build idempotency keys
    v_user_key := 'tg_verify_reward_' || v_user.id::text;
    v_tgid_key := 'tg_verify_reward_tgid_' || v_user.telegram_id::text;
    
    v_clean_phone := regexp_replace(COALESCE(v_user.phone, ''), '[^0-9]', '', 'g');
    v_phone_key := CASE WHEN v_clean_phone <> '' THEN 'tg_verify_reward_phone_' || v_clean_phone ELSE NULL END;

    -- 3. Check if user UUID, Telegram ID, or phone number has ever received this reward
    IF EXISTS (
        SELECT 1 FROM public.linkoin_transactions 
        WHERE idempotency_key = v_user_key
           OR idempotency_key = v_tgid_key
           OR (v_phone_key IS NOT NULL AND idempotency_key = v_phone_key)
    ) THEN
        RAISE EXCEPTION 'This account, Telegram identity, or phone number has already claimed the verification reward.';
    END IF;

    -- 4. Credit account with primary Telegram ID key
    INSERT INTO public.linkoin_transactions (user_id, amount, transaction_type, description, idempotency_key)
    VALUES (v_user.id, 50, 'reward', 'Telegram Verification Mission', v_tgid_key);

    -- 5. Burn phone sentinel (0 amount) to permanently prevent recycled credit farming
    IF v_phone_key IS NOT NULL THEN
        INSERT INTO public.linkoin_transactions (user_id, amount, transaction_type, description, idempotency_key)
        VALUES (v_user.id, 0, 'sentinel', 'Phone Lock Sentinel for Telegram Verification', v_phone_key)
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    -- 6. Stamp legacy user key for backward-compatibility
    INSERT INTO public.linkoin_transactions (user_id, amount, transaction_type, description, idempotency_key)
    VALUES (v_user.id, 0, 'sentinel', 'User Lock Sentinel for Telegram Verification', v_user_key)
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object('success', true, 'amount_granted', 50);
END;


-- Function: protect_profile_fields

BEGIN
    IF auth.role() = 'authenticated' THEN
        -- Only bypass protected balance columns if internal system flag is raised
        IF current_setting('linkup.bypass_protect', true) IS DISTINCT FROM 'true' THEN
            NEW.linkoin_balance = OLD.linkoin_balance;
            NEW.level = OLD.level;
            NEW.is_pro = OLD.is_pro;
            NEW.pro_expires_at = OLD.pro_expires_at;
        END IF;

        -- SECURITY BLOCKADE: Verified phone numbers cannot be edited via client forms
        IF OLD.registered_with_telegram = true AND NEW.phone IS DISTINCT FROM OLD.phone THEN
            RAISE EXCEPTION 'Security Policy: Verified phone numbers cannot be changed directly in settings. Please update your number via our verified Telegram bot.';
        END IF;

        -- Phone Normalization
        IF NEW.phone IS NOT NULL THEN
            NEW.phone := replace(NEW.phone, ' ', '');
            IF NEW.phone LIKE '0%' THEN
                NEW.phone := '+251' || substring(NEW.phone from 2);
            ELSIF NEW.phone NOT LIKE '+%' THEN
                NEW.phone := '+' || NEW.phone;
            END IF;
        END IF;

        -- Identity & Telegram Trust Invalidation on unverified changes
        IF NEW.phone IS DISTINCT FROM OLD.phone THEN
            NEW.registered_with_telegram := false;
            NEW.telegram_id := NULL;
            NEW.telegram_username := NULL;
        ELSE
            NEW.telegram_id := OLD.telegram_id;
            NEW.telegram_username := OLD.telegram_username;
            NEW.registered_with_telegram := OLD.registered_with_telegram;
        END IF;
    END IF;
    
    RETURN NEW;
END;


-- Function: claim_device_lease

DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false);
    END IF;

    UPDATE public.user_device_seats 
    SET last_lease_at = now()
    WHERE user_id = v_user_id AND device_id = p_device_id;

    RETURN jsonb_build_object('success', true, 'claimed_at', now());
END;


-- Function: sync_device_session

DECLARE
    v_user_id UUID := auth.uid();
    v_existing_slot RECORD;
    v_is_primary BOOLEAN := false;
    v_device_count INT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthenticated session sync';
    END IF;

    -- 1. Check existing seat for this device category (mobile or desktop)
    SELECT * INTO v_existing_slot 
    FROM public.user_device_seats 
    WHERE user_id = v_user_id AND device_type = p_device_type;

    -- CASE A: First time registering this device category
    IF NOT FOUND THEN
        SELECT count(*) INTO v_device_count 
        FROM public.user_device_seats 
        WHERE user_id = v_user_id;

        -- Mobile Anchor Priority: Mobile always takes primary if first device or if upgrading from PC
        IF p_device_type = 'mobile' THEN
            v_is_primary := true;
            -- Demote any previous desktop primary to companion
            UPDATE public.user_device_seats 
            SET is_primary = false 
            WHERE user_id = v_user_id AND device_type = 'desktop';
        ELSIF v_device_count = 0 THEN
            -- First device ever is desktop, temporarily primary until mobile arrives
            v_is_primary := true;
        END IF;

        INSERT INTO public.user_device_seats (
            user_id, device_id, device_type, device_name, is_primary, last_active_at, last_lease_at
        ) VALUES (
            v_user_id, p_device_id, p_device_type, p_device_name, v_is_primary, now(), now()
        );

        RETURN jsonb_build_object(
            'status', 'registered',
            'device_type', p_device_type,
            'is_primary', v_is_primary
        );
    END IF;

    -- CASE B: Same physical device returning (Normal Session Refresh)
    IF v_existing_slot.device_id = p_device_id THEN
        IF p_device_type = 'mobile' AND NOT v_existing_slot.is_primary THEN
            v_is_primary := true;
            UPDATE public.user_device_seats SET is_primary = false WHERE user_id = v_user_id AND device_type = 'desktop';
        ELSE
            v_is_primary := v_existing_slot.is_primary;
        END IF;

        UPDATE public.user_device_seats 
        SET last_active_at = now(),
            device_name = p_device_name,
            is_primary = v_is_primary
        WHERE user_id = v_user_id AND device_type = p_device_type;

        RETURN jsonb_build_object(
            'status', 'active',
            'device_type', p_device_type,
            'is_primary', v_is_primary
        );
    END IF;

    -- CASE C: Different device of the same type colliding
    IF p_device_type = 'desktop' THEN
        -- Ephemeral Companion Policy: Desktop auto-replaces the old PC seamlessly!
        UPDATE public.user_device_seats 
        SET device_id = p_device_id,
            device_name = p_device_name,
            last_active_at = now(),
            last_lease_at = now()
        WHERE user_id = v_user_id AND device_type = 'desktop';

        RETURN jsonb_build_object(
            'status', 'replaced_secondary',
            'device_type', 'desktop',
            'replaced_device_name', v_existing_slot.device_name
        );
    ELSE
        -- Mobile Collision: Primary Anchor requires confirmation unless forced
        IF NOT p_force_transfer THEN
            RETURN jsonb_build_object(
                'status', 'requires_primary_confirmation',
                'current_primary_name', v_existing_slot.device_name
            );
        ELSE
            -- User confirmed switch to new primary phone
            UPDATE public.user_device_seats 
            SET device_id = p_device_id,
                device_name = p_device_name,
                is_primary = true,
                last_active_at = now(),
                last_lease_at = now()
            WHERE user_id = v_user_id AND device_type = 'mobile';

            UPDATE public.user_device_seats SET is_primary = false WHERE user_id = v_user_id AND device_type = 'desktop';

            RETURN jsonb_build_object(
                'status', 'transferred_primary',
                'device_type', 'mobile'
            );
        END IF;
    END IF;
END;


-- Function: user_has_password

  SELECT COALESCE((encrypted_password IS NOT NULL AND encrypted_password != ''), false)
  FROM auth.users
  WHERE id = auth.uid();


-- Function: heartbeat_device_lease

DECLARE
    v_user_id UUID := auth.uid();
    v_my_seat RECORD;
    v_other_seat RECORD;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthenticated');
    END IF;

    -- 1. Verify this device is officially seated
    SELECT * INTO v_my_seat 
    FROM public.user_device_seats 
    WHERE user_id = v_user_id AND device_id = p_device_id;

    IF NOT FOUND THEN
        -- Device was replaced or evicted
        RETURN jsonb_build_object('status', 'evicted');
    END IF;

    -- 2. Update active presence timestamp
    UPDATE public.user_device_seats 
    SET last_active_at = now()
    WHERE id = v_my_seat.id;

    -- 3. Check if another device holds a newer active lease (< 45s old)
    SELECT device_name, device_type, last_lease_at INTO v_other_seat
    FROM public.user_device_seats
    WHERE user_id = v_user_id 
      AND device_id != p_device_id
      AND last_lease_at > (now() - INTERVAL '45 seconds')
      AND last_lease_at > COALESCE(v_my_seat.last_lease_at, '1970-01-01'::timestamptz);

    IF FOUND THEN
        RETURN jsonb_build_object(
            'status', 'lease_conflict',
            'holder_name', v_other_seat.device_name,
            'holder_type', v_other_seat.device_type
        );
    END IF;

    -- 4. No conflict: refresh active lease so other devices cannot claim without a challenge
    UPDATE public.user_device_seats
    SET last_lease_at = now()
    WHERE id = v_my_seat.id;

    RETURN jsonb_build_object('status', 'ok');
END;


-- Function: get_flashcard_deck_stats

DECLARE
    v_user_id UUID := auth.uid();
    v_mistakes_due INT := 0;
    v_decks jsonb;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('mistakes_due', 0, 'course_decks', '[]'::jsonb);
    END IF;

    -- Mistakes count (Exam mistakes + custom cards marked mistake)
    SELECT COUNT(*)
    INTO v_mistakes_due
    FROM (
        SELECT umf.id, srs.card_id, srs.next_review_at
        FROM public.user_mistake_flashcards umf
        LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = umf.id AND srs.user_id = v_user_id
        WHERE umf.user_id = v_user_id
        UNION ALL
        SELECT ucf.id, srs.card_id, srs.next_review_at
        FROM public.user_custom_flashcards ucf
        LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = ucf.id AND srs.user_id = v_user_id
        WHERE ucf.user_id = v_user_id AND ucf.is_mistake = true
    ) m
    WHERE m.card_id IS NULL OR m.next_review_at <= NOW();

    -- Course Decks totals and due counts (Public + Private Miron cards)
    SELECT jsonb_agg(d)
    INTO v_decks
    FROM (
        SELECT 
            all_cards.course_code,
            COALESCE(b.title, all_cards.course_code) as title,
            COUNT(all_cards.id) as total_cards,
            COUNT(all_cards.id) FILTER (WHERE all_cards.srs_card_id IS NULL OR all_cards.next_review_at <= NOW()) as due_cards
        FROM (
            SELECT cf.id, cf.course_code, srs.card_id as srs_card_id, srs.next_review_at
            FROM public.course_flashcards cf
            LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = cf.id AND srs.user_id = v_user_id
            UNION ALL
            SELECT ucf.id, ucf.course_code, srs.card_id as srs_card_id, srs.next_review_at
            FROM public.user_custom_flashcards ucf
            LEFT JOIN public.user_flashcard_srs srs ON srs.card_id = ucf.id AND srs.user_id = v_user_id
            WHERE ucf.user_id = v_user_id
        ) all_cards
        LEFT JOIN public.books b ON b.course_code = all_cards.course_code
        GROUP BY all_cards.course_code, b.title
        ORDER BY all_cards.course_code ASC
    ) d;

    RETURN jsonb_build_object(
        'mistakes_due', v_mistakes_due,
        'course_decks', COALESCE(v_decks, '[]'::jsonb)
    );
END;


-- Function: cooldown_gemini_api_key

BEGIN
    UPDATE public.api_keys
    SET cooldown_until = NOW() + (p_seconds || ' seconds')::interval
    WHERE id = p_id;
END;


-- Function: search_miron_memories

DECLARE
    q TEXT := TRIM(COALESCE(p_query, ''));
    res JSONB;
BEGIN
    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO res
    FROM (
        SELECT id, memory_type, title, content, steps_json, tags, importance, pinned, use_count, worthiness_reason, created_at, updated_at
        FROM public.miron_memories
        WHERE (p_type = 'all' OR memory_type = p_type)
          AND (
              q = ''
              OR title ILIKE '%' || q || '%'
              OR content ILIKE '%' || q || '%'
              OR array_to_string(tags, ' ') ILIKE '%' || q || '%'
          )
        ORDER BY
            pinned DESC,
            (importance * 2 + LEAST(use_count, 20)) DESC,
            updated_at DESC
        LIMIT GREATEST(1, LEAST(p_limit, 50))
    ) t;

    RETURN res;
END;


-- Function: bridge_finish_job

declare
  v_expected text;
begin
  select worker_secret into v_expected from public.miron_bridge_config where id = 1;
  if coalesce(v_expected, '') = '' or p_secret is distinct from v_expected then
    raise exception 'UNAUTHORIZED_WORKER' using errcode = '42501';
  end if;
  update public.miron_bridge_jobs
     set status = p_status,
         error_message = p_error_message,
         completed_at = case when p_status in ('completed', 'failed', 'timeout', 'cancelled') then now() else completed_at end
   where id = p_job_id;
end;


-- Function: is_visual_note_locked

DECLARE
    v_cfg jsonb;
    v_mode text;
    v_free_pages int;
BEGIN
    IF p_is_pro THEN
        RETURN false;
    END IF;

    SELECT value INTO v_cfg FROM public.system_config WHERE key = 'visual_notes_gating';
    v_mode := COALESCE(v_cfg->>'mode', 'free_all');
    v_free_pages := COALESCE((v_cfg->>'free_pages_per_chapter')::int, 2);

    IF v_mode = 'free_all' THEN
        RETURN false;
    END IF;

    IF p_is_free_override IS NOT NULL THEN
        RETURN NOT p_is_free_override;
    END IF;

    IF v_mode = 'chapter_teaser' THEN
        RETURN COALESCE(p_page_number, 999) > v_free_pages;
    END IF;

    -- Default production rule: Chapter 1 free, Chapters 2+ Gold-locked
    RETURN COALESCE(p_chapter_number, 1) > 1;
END;


-- Function: record_gemini_outcome

DECLARE
  v_bucket timestamptz := to_timestamp(floor(extract(epoch FROM now()) / 600) * 600);
  v_cfg public.gemini_mode_config%ROWTYPE;
BEGIN
  SELECT * INTO v_cfg FROM public.gemini_mode_config WHERE id = 1;

  INSERT INTO public.gemini_model_stats AS s
    (model_id, bucket, attempts, successes, c503, c429, c_error, c_loop, c_timeout, ttft_sum_ms, total_sum_ms)
  VALUES (
    p_model, v_bucket,
    CASE WHEN p_outcome = '429' THEN 0 ELSE 1 END,
    CASE WHEN p_outcome = 'success' THEN 1 ELSE 0 END,
    (p_outcome = '503')::int, (p_outcome = '429')::int, (p_outcome = 'error')::int,
    (p_outcome = 'loop')::int, (p_outcome = 'timeout')::int,
    CASE WHEN p_outcome = 'success' THEN COALESCE(p_ttft_ms, 0) ELSE 0 END,
    CASE WHEN p_outcome = 'success' THEN COALESCE(p_total_ms, 0) ELSE 0 END
  )
  ON CONFLICT (model_id, bucket) DO UPDATE SET
    attempts     = s.attempts     + EXCLUDED.attempts,
    successes    = s.successes    + EXCLUDED.successes,
    c503         = s.c503         + EXCLUDED.c503,
    c429         = s.c429         + EXCLUDED.c429,
    c_error      = s.c_error      + EXCLUDED.c_error,
    c_loop       = s.c_loop       + EXCLUDED.c_loop,
    c_timeout    = s.c_timeout    + EXCLUDED.c_timeout,
    ttft_sum_ms  = s.ttft_sum_ms  + EXCLUDED.ttft_sum_ms,
    total_sum_ms = s.total_sum_ms + EXCLUDED.total_sum_ms;

  -- Shared circuit breaker
  IF p_outcome IN ('503', 'timeout', 'error', 'loop') THEN
    UPDATE public.gemini_model_ladder l SET
      fail_count = CASE
        WHEN l.fail_window_start IS NULL
          OR l.fail_window_start < now() - (v_cfg.breaker_window_s * interval '1 second')
        THEN 1 ELSE l.fail_count + 1 END,
      fail_window_start = CASE
        WHEN l.fail_window_start IS NULL
          OR l.fail_window_start < now() - (v_cfg.breaker_window_s * interval '1 second')
        THEN now() ELSE l.fail_window_start END
    WHERE l.model_id = p_model;

    UPDATE public.gemini_model_ladder l SET
      cooldown_until = now() + (v_cfg.breaker_cooldown_s * interval '1 second'),
      fail_count = 0,
      fail_window_start = NULL
    WHERE l.model_id = p_model AND l.fail_count >= v_cfg.breaker_fail_threshold;
  ELSIF p_outcome = 'success' THEN
    UPDATE public.gemini_model_ladder l SET
      fail_count = 0, fail_window_start = NULL,
      cooldown_until = CASE WHEN l.cooldown_until > now() THEN NULL ELSE l.cooldown_until END
    WHERE l.model_id = p_model AND (l.fail_count > 0 OR l.cooldown_until > now());
  END IF;

  IF random() < 0.02 THEN
    DELETE FROM public.gemini_model_stats WHERE bucket < now() - interval '21 days';
  END IF;
END;


-- Function: get_amharic_note_page

DECLARE
    v_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_is_pro boolean := public.is_current_user_pro();
    v_row record;
    v_locked boolean;
BEGIN
    SELECT
        p.*,
        an.chapter_title,
        an.is_free_override AS chapter_free_override,
        an.total_pages AS chapter_total_pages,
        an.thumbnail_svg AS chapter_thumbnail_svg
    INTO v_row
    FROM public.amharic_note_pages p
    JOIN public.amharic_notes an ON an.id = p.note_id
    WHERE p.course_code = v_code
      AND p.chapter_num = p_chapter_num
      AND p.page_number = p_page_number
      AND p.is_published = true
      AND an.is_published = true
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    v_locked := public.is_amharic_note_page_locked(
        v_row.chapter_num,
        v_row.page_number,
        v_row.chapter_free_override,
        v_row.is_free_override,
        v_is_pro
    );

    RETURN jsonb_build_object(
        'id', v_row.id,
        'note_id', v_row.note_id,
        'course_code', v_row.course_code,
        'chapter_num', v_row.chapter_num,
        'chapter_title', v_row.chapter_title,
        'page_number', v_row.page_number,
        'page_type', v_row.page_type,
        'total_pages', v_row.chapter_total_pages,
        'section_id', v_row.section_id,
        'section_title', v_row.section_title,
        'short_title', v_row.short_title,
        'book_pages', v_row.book_pages,
        'keywords', v_row.keywords,
        'byte_size', v_row.byte_size,
        'thumbnail_svg', COALESCE(v_row.thumbnail_svg, v_row.chapter_thumbnail_svg),
        'is_locked', v_locked,
        'html_content', CASE WHEN v_locked THEN NULL ELSE v_row.html_content END
    );
END;


-- Function: lease_gemini_api_key

DECLARE
    selected_id bigint;
    found_key text;
BEGIN
    -- Pre-flight billing check: Consume credits if billable
    IF p_cost > 0 AND p_user_id IS NOT NULL THEN
        PERFORM public.consume_miron_credits(p_cost, p_user_id);
    END IF;

    -- Pick the oldest used active key not currently in cooldown
    SELECT k.id, k.api_key
    INTO selected_id, found_key
    FROM public.api_keys k
    WHERE k.service = 'gemini'
      AND k.is_active = true
      AND (k.cooldown_until IS NULL OR k.cooldown_until <= NOW())
      AND (NOT p_exclude_selective OR COALESCE(k.is_model_selective, false) = false)
    ORDER BY k.last_used_at ASC NULLS FIRST
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF found_key IS NOT NULL THEN
        UPDATE public.api_keys ak
        SET last_used_at = NOW()
        WHERE ak.id = selected_id;

        RETURN QUERY SELECT selected_id, found_key;
    ELSE
        RAISE EXCEPTION 'NO_API_KEYS_AVAILABLE';
    END IF;
END;


-- Function: is_cheat_sheet_page_locked

DECLARE
    v_cfg jsonb;
    v_mode text;
    v_free_pages int;
BEGIN
    IF p_is_pro THEN
        RETURN false;
    END IF;

    SELECT value INTO v_cfg FROM public.system_config WHERE key = 'cheat_sheets_gating';
    v_mode := COALESCE(v_cfg->>'mode', 'free_all');
    v_free_pages := COALESCE((v_cfg->>'free_pages_per_chapter')::int, 2);

    -- Development / testing override
    IF v_mode = 'free_all' THEN
        RETURN false;
    END IF;

    -- Per-page explicit override wins
    IF p_page_free_override IS NOT NULL THEN
        RETURN NOT p_page_free_override;
    END IF;

    -- Per-chapter explicit override next
    IF p_chapter_free_override IS NOT NULL THEN
        RETURN NOT p_chapter_free_override;
    END IF;

    -- Option B: First N pages of every chapter free, rest Gold-locked
    IF v_mode = 'chapter_teaser' THEN
        RETURN p_page_number > v_free_pages;
    END IF;

    -- Option A fallback: Chapter 1 free, Chapters 2+ Gold-locked
    IF v_mode = 'chapter_1_free' THEN
        RETURN p_chapter_num > 1;
    END IF;

    RETURN false;
END;


-- Function: get_cheat_sheet_courses

DECLARE
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(row_obj ORDER BY row_obj->>'course_code' ASC), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'course_code', cs.course_code,
            'title', COALESCE(bk.friendly_name, bk.title, REPLACE(cs.course_code, '_', ' ')),
            'book_title', bk.title,
            'cover_url', bk.cover_url,
            'icon', COALESCE(bk.icon, 'fa-scroll'),
            'chapter_count', COUNT(DISTINCT cs.id)::int,
            'total_pages', COALESCE(SUM(cs.total_pages), 0)::int,
            'updated_at', MAX(cs.updated_at)
        ) AS row_obj
        FROM public.cheat_sheets cs
        LEFT JOIN LATERAL (
            SELECT b.title, b.friendly_name, b.cover_url, b.icon
            FROM public.books b
            WHERE UPPER(REGEXP_REPLACE(TRIM(COALESCE(b.course_code, '')), '\s+', '_', 'g')) = cs.course_code
            ORDER BY b.is_published DESC, b.created_at DESC
            LIMIT 1
        ) bk ON true
        WHERE cs.is_published = true
        GROUP BY cs.course_code, bk.friendly_name, bk.title, bk.cover_url, bk.icon
    ) sub;

    RETURN v_res;
END;


-- Function: get_visual_note_chapters

DECLARE
    v_norm_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_lang text := LOWER(TRIM(COALESCE(p_language, 'am')));
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(item ORDER BY (item->>'chapter_number')::int ASC), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'course_code', v_norm_code,
            'chapter_number', cvn.chapter_number,
            'chapter_title', COALESCE(MAX(NULLIF(cvn.chapter_title, '')), 'Chapter ' || COALESCE(cvn.chapter_number, 1)::text),
            'sheet_count', COUNT(*)::int,
            'section_count', COUNT(DISTINCT NULLIF(cvn.section_id, ''))::int,
            'first_page', MIN(cvn.page_number)::int,
            'last_page', MAX(cvn.page_number)::int,
            'free_count', COUNT(*) FILTER (WHERE NOT public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro))::int,
            'locked_count', COUNT(*) FILTER (WHERE public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro))::int
        ) AS item
        FROM public.course_visual_notebooks cvn
        WHERE UPPER(REGEXP_REPLACE(TRIM(COALESCE(cvn.course_code, '')), '\s+', '_', 'g')) = v_norm_code
          AND LOWER(TRIM(COALESCE(cvn.language, 'am'))) = v_lang
          AND cvn.is_published = true
        GROUP BY cvn.chapter_number
    ) sub;

    RETURN v_res;
END;


-- Function: get_visual_note_chapter_sheets

DECLARE
    v_norm_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_lang text := LOWER(TRIM(COALESCE(p_language, 'am')));
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', cvn.id,
            'course_code', v_norm_code,
            'chapter_number', cvn.chapter_number,
            'chapter_title', COALESCE(cvn.chapter_title, 'Chapter ' || COALESCE(cvn.chapter_number, 1)::text),
            'page_number', cvn.page_number,
            'section_id', COALESCE(cvn.section_id, ''),
            'topic_title', cvn.topic_title,
            'short_title', COALESCE(cvn.short_title, cvn.topic_title),
            'is_locked', public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro),
            'html_body', CASE WHEN public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro) THEN NULL ELSE cvn.html_body END,
            'scoped_css', CASE WHEN public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro) THEN NULL ELSE cvn.scoped_css END
        ) ORDER BY cvn.page_number ASC
    ), '[]'::jsonb)
    INTO v_res
    FROM public.course_visual_notebooks cvn
    WHERE UPPER(REGEXP_REPLACE(TRIM(COALESCE(cvn.course_code, '')), '\s+', '_', 'g')) = v_norm_code
      AND cvn.chapter_number = p_chapter_number
      AND LOWER(TRIM(COALESCE(cvn.language, 'am'))) = v_lang
      AND cvn.is_published = true;

    RETURN v_res;
END;


-- Function: get_cheat_sheet_page

DECLARE
    v_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_is_pro boolean := public.is_current_user_pro();
    v_row record;
    v_locked boolean;
BEGIN
    SELECT
        p.*,
        cs.chapter_title,
        cs.is_free_override AS chapter_free_override,
        cs.total_pages AS chapter_total_pages,
        cs.thumbnail_svg AS chapter_thumbnail_svg
    INTO v_row
    FROM public.cheat_sheet_pages p
    JOIN public.cheat_sheets cs ON cs.id = p.sheet_id
    WHERE p.course_code = v_code
      AND p.chapter_num = p_chapter_num
      AND p.page_number = p_page_number
      AND p.is_published = true
      AND cs.is_published = true
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    v_locked := public.is_cheat_sheet_page_locked(
        v_row.chapter_num,
        v_row.page_number,
        v_row.chapter_free_override,
        v_row.is_free_override,
        v_is_pro
    );

    RETURN jsonb_build_object(
        'id', v_row.id,
        'sheet_id', v_row.sheet_id,
        'course_code', v_row.course_code,
        'chapter_num', v_row.chapter_num,
        'chapter_title', v_row.chapter_title,
        'page_number', v_row.page_number,
        'page_type', v_row.page_type,
        'total_pages', v_row.chapter_total_pages,
        'section_id', v_row.section_id,
        'section_title', v_row.section_title,
        'short_title', v_row.short_title,
        'book_pages', v_row.book_pages,
        'keywords', v_row.keywords,
        'byte_size', v_row.byte_size,
        'thumbnail_svg', COALESCE(v_row.thumbnail_svg, v_row.chapter_thumbnail_svg),
        'is_locked', v_locked,
        'html_content', CASE WHEN v_locked THEN NULL ELSE v_row.html_content END
    );
END;


-- Function: search_cheat_sheets

DECLARE
    v_q text := LOWER(TRIM(COALESCE(p_query, '')));
    v_code text := CASE WHEN p_course_code IS NULL OR TRIM(p_course_code) = '' THEN NULL ELSE UPPER(REGEXP_REPLACE(TRIM(p_course_code), '\s+', '_', 'g')) END;
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    IF v_q = '' THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'id', p.id,
            'course_code', p.course_code,
            'chapter_num', p.chapter_num,
            'chapter_title', cs.chapter_title,
            'page_number', p.page_number,
            'section_id', p.section_id,
            'section_title', p.section_title,
            'short_title', p.short_title,
            'book_pages', p.book_pages,
            'keywords', p.keywords,
            'is_locked', public.is_cheat_sheet_page_locked(cs.chapter_num, p.page_number, cs.is_free_override, p.is_free_override, v_is_pro)
        ) AS item
        FROM public.cheat_sheet_pages p
        JOIN public.cheat_sheets cs ON cs.id = p.sheet_id
        WHERE p.is_published = true
          AND cs.is_published = true
          AND (v_code IS NULL OR p.course_code = v_code)
          AND (
              LOWER(p.short_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_id) LIKE '%' || v_q || '%'
              OR LOWER(cs.chapter_title) LIKE '%' || v_q || '%'
              OR LOWER(p.course_code) LIKE '%' || v_q || '%'
              OR EXISTS (
                  SELECT 1 FROM unnest(p.keywords) kw
                  WHERE LOWER(kw) LIKE '%' || v_q || '%'
              )
          )
        ORDER BY p.course_code ASC, p.chapter_num ASC, p.page_number ASC
        LIMIT GREATEST(1, LEAST(p_limit, 60))
    ) sub;

    RETURN v_res;
END;


-- Function: get_cheat_sheet_chapter_outline

DECLARE
    v_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_is_pro boolean := public.is_current_user_pro();
    v_sheet record;
    v_pages jsonb;
BEGIN
    SELECT * INTO v_sheet
    FROM public.cheat_sheets
    WHERE course_code = v_code
      AND chapter_num = p_chapter_num
      AND is_published = true
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', p.id,
            'page_number', p.page_number,
            'page_type', p.page_type,
            'section_id', p.section_id,
            'section_title', p.section_title,
            'short_title', p.short_title,
            'book_pages', p.book_pages,
            'keywords', p.keywords,
            'byte_size', p.byte_size,
            'thumbnail_svg', COALESCE(p.thumbnail_svg, v_sheet.thumbnail_svg),
            'is_locked', public.is_cheat_sheet_page_locked(v_sheet.chapter_num, p.page_number, v_sheet.is_free_override, p.is_free_override, v_is_pro)
        ) ORDER BY p.page_number ASC
    ), '[]'::jsonb)
    INTO v_pages
    FROM public.cheat_sheet_pages p
    WHERE p.sheet_id = v_sheet.id
      AND p.is_published = true;

    RETURN jsonb_build_object(
        'id', v_sheet.id,
        'course_code', v_sheet.course_code,
        'chapter_num', v_sheet.chapter_num,
        'chapter_title', v_sheet.chapter_title,
        'total_pages', jsonb_array_length(v_pages),
        'plan_summary', v_sheet.plan_summary,
        'thumbnail_svg', v_sheet.thumbnail_svg,
        'pages', v_pages
    );
END;


-- Function: search_visual_notes

DECLARE
    v_q text := LOWER(TRIM(COALESCE(p_query, '')));
    v_norm_code text := CASE WHEN p_course_code IS NULL OR TRIM(p_course_code) = '' THEN NULL ELSE UPPER(REGEXP_REPLACE(TRIM(p_course_code), '\s+', '_', 'g')) END;
    v_lang text := LOWER(TRIM(COALESCE(p_language, 'am')));
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    IF v_q = '' THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'id', cvn.id,
            'course_code', UPPER(REGEXP_REPLACE(TRIM(COALESCE(cvn.course_code, '')), '\s+', '_', 'g')),
            'chapter_number', cvn.chapter_number,
            'chapter_title', COALESCE(cvn.chapter_title, 'Chapter ' || COALESCE(cvn.chapter_number, 1)::text),
            'page_number', cvn.page_number,
            'section_id', COALESCE(cvn.section_id, ''),
            'short_title', COALESCE(cvn.short_title, cvn.topic_title),
            'is_locked', public.is_visual_note_locked(cvn.chapter_number, cvn.page_number, cvn.is_free_override, v_is_pro)
        ) AS item
        FROM public.course_visual_notebooks cvn
        WHERE cvn.is_published = true
          AND LOWER(TRIM(COALESCE(cvn.language, 'am'))) = v_lang
          AND (v_norm_code IS NULL OR UPPER(REGEXP_REPLACE(TRIM(COALESCE(cvn.course_code, '')), '\s+', '_', 'g')) = v_norm_code)
          AND (
              LOWER(COALESCE(cvn.short_title, '')) LIKE '%' || v_q || '%'
              OR LOWER(COALESCE(cvn.topic_title, '')) LIKE '%' || v_q || '%'
              OR LOWER(COALESCE(cvn.section_id, '')) LIKE '%' || v_q || '%'
              OR LOWER(COALESCE(cvn.chapter_title, '')) LIKE '%' || v_q || '%'
              OR LOWER(COALESCE(cvn.course_code, '')) LIKE '%' || v_q || '%'
              OR EXISTS (
                  SELECT 1 FROM unnest(cvn.keywords) kw
                  WHERE LOWER(kw) LIKE '%' || v_q || '%'
              )
          )
        ORDER BY cvn.course_code ASC, cvn.chapter_number ASC, cvn.page_number ASC
        LIMIT GREATEST(1, LEAST(p_limit, 60))
    ) sub;

    RETURN v_res;
END;


-- Function: get_amharic_note_courses

DECLARE
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(row_obj ORDER BY row_obj->>'course_code' ASC), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'course_code', an.course_code,
            'title', COALESCE(bk.friendly_name, bk.title, REPLACE(an.course_code, '_', ' ')),
            'book_title', bk.title,
            'cover_url', bk.cover_url,
            'icon', COALESCE(bk.icon, 'fa-book-open'),
            'chapter_count', COUNT(DISTINCT an.id)::int,
            'total_pages', COALESCE(SUM(an.total_pages), 0)::int,
            'updated_at', MAX(an.updated_at)
        ) AS row_obj
        FROM public.amharic_notes an
        LEFT JOIN LATERAL (
            SELECT b.title, b.friendly_name, b.cover_url, b.icon
            FROM public.books b
            WHERE UPPER(REGEXP_REPLACE(TRIM(COALESCE(b.course_code, '')), '\s+', '_', 'g')) = an.course_code
            ORDER BY b.is_published DESC, b.created_at DESC
            LIMIT 1
        ) bk ON true
        WHERE an.is_published = true
        GROUP BY an.course_code, bk.friendly_name, bk.title, bk.cover_url, bk.icon
    ) sub;

    RETURN v_res;
END;


-- Function: get_amharic_note_chapters

DECLARE
    v_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', an.id,
            'course_code', an.course_code,
            'chapter_num', an.chapter_num,
            'chapter_title', an.chapter_title,
            'total_pages', COALESCE(pg_stats.page_count, an.total_pages),
            'free_pages', COALESCE(pg_stats.free_count, 0),
            'locked_pages', COALESCE(pg_stats.locked_count, 0),
            'section_count', COALESCE(pg_stats.section_count, 0),
            'plan_summary', an.plan_summary,
            'thumbnail_svg', an.thumbnail_svg,
            'updated_at', an.updated_at
        ) ORDER BY an.chapter_num ASC
    ), '[]'::jsonb)
    INTO v_res
    FROM public.amharic_notes an
    LEFT JOIN LATERAL (
        SELECT
            COUNT(*)::int AS page_count,
            COUNT(*) FILTER (WHERE NOT public.is_amharic_note_page_locked(an.chapter_num, p.page_number, an.is_free_override, p.is_free_override, v_is_pro))::int AS free_count,
            COUNT(*) FILTER (WHERE public.is_amharic_note_page_locked(an.chapter_num, p.page_number, an.is_free_override, p.is_free_override, v_is_pro))::int AS locked_count,
            COUNT(DISTINCT NULLIF(p.section_id, ''))::int AS section_count
        FROM public.amharic_note_pages p
        WHERE p.note_id = an.id AND p.is_published = true
    ) pg_stats ON true
    WHERE an.course_code = v_code
      AND an.is_published = true;

    RETURN v_res;
END;


-- Function: bump_gemini_key_usage

  insert into public.gemini_key_usage as u (key_id, model_id, bucket, success_count)
  values (p_key_id, p_model, date_trunc('hour', now()), 1)
  on conflict (key_id, model_id, bucket)
  do update set success_count = u.success_count + 1;


-- Function: search_amharic_notes

DECLARE
    v_q text := LOWER(TRIM(COALESCE(p_query, '')));
    v_code text := CASE WHEN p_course_code IS NULL OR TRIM(p_course_code) = '' THEN NULL ELSE UPPER(REGEXP_REPLACE(TRIM(p_course_code), '\s+', '_', 'g')) END;
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    IF v_q = '' THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'id', p.id,
            'course_code', p.course_code,
            'chapter_num', p.chapter_num,
            'chapter_title', an.chapter_title,
            'page_number', p.page_number,
            'section_id', p.section_id,
            'section_title', p.section_title,
            'short_title', p.short_title,
            'book_pages', p.book_pages,
            'keywords', p.keywords,
            'is_locked', public.is_amharic_note_page_locked(an.chapter_num, p.page_number, an.is_free_override, p.is_free_override, v_is_pro)
        ) AS item
        FROM public.amharic_note_pages p
        JOIN public.amharic_notes an ON an.id = p.note_id
        WHERE p.is_published = true
          AND an.is_published = true
          AND (v_code IS NULL OR p.course_code = v_code)
          AND (
              LOWER(p.short_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_id) LIKE '%' || v_q || '%'
              OR LOWER(an.chapter_title) LIKE '%' || v_q || '%'
              OR LOWER(p.course_code) LIKE '%' || v_q || '%'
              OR EXISTS (
                  SELECT 1 FROM unnest(p.keywords) kw
                  WHERE LOWER(kw) LIKE '%' || v_q || '%'
              )
          )
        ORDER BY p.course_code ASC, p.chapter_num ASC, p.page_number ASC
        LIMIT GREATEST(1, LEAST(p_limit, 60))
    ) sub;

    RETURN v_res;
END;


-- Function: get_amharic_note_chapter_outline

DECLARE
    v_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_is_pro boolean := public.is_current_user_pro();
    v_note record;
    v_pages jsonb;
BEGIN
    SELECT * INTO v_note
    FROM public.amharic_notes
    WHERE course_code = v_code
      AND chapter_num = p_chapter_num
      AND is_published = true
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', p.id,
            'page_number', p.page_number,
            'page_type', p.page_type,
            'section_id', p.section_id,
            'section_title', p.section_title,
            'short_title', p.short_title,
            'book_pages', p.book_pages,
            'keywords', p.keywords,
            'byte_size', p.byte_size,
            'thumbnail_svg', COALESCE(p.thumbnail_svg, v_note.thumbnail_svg),
            'is_locked', public.is_amharic_note_page_locked(v_note.chapter_num, p.page_number, v_note.is_free_override, p.is_free_override, v_is_pro)
        ) ORDER BY p.page_number ASC
    ), '[]'::jsonb)
    INTO v_pages
    FROM public.amharic_note_pages p
    WHERE p.note_id = v_note.id
      AND p.is_published = true;

    RETURN jsonb_build_object(
        'id', v_note.id,
        'course_code', v_note.course_code,
        'chapter_num', v_note.chapter_num,
        'chapter_title', v_note.chapter_title,
        'total_pages', jsonb_array_length(v_pages),
        'plan_summary', v_note.plan_summary,
        'thumbnail_svg', v_note.thumbnail_svg,
        'pages', v_pages
    );
END;


-- Function: get_amharic_note_book_sheets

DECLARE
    v_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', p.id,
            'course_code', p.course_code,
            'chapter_num', an.chapter_num,
            'chapter_title', an.chapter_title,
            'sheet_page_number', p.page_number,
            'book_pages', p.book_pages,
            'book_page', COALESCE(p.book_pages[1], p.page_number),
            'section_id', p.section_id,
            'section_title', p.section_title,
            'short_title', p.short_title,
            'is_locked', public.is_amharic_note_page_locked(an.chapter_num, p.page_number, an.is_free_override, p.is_free_override, v_is_pro),
            'html_content', CASE
                WHEN public.is_amharic_note_page_locked(an.chapter_num, p.page_number, an.is_free_override, p.is_free_override, v_is_pro) THEN NULL
                ELSE p.html_content
            END
        ) ORDER BY an.chapter_num ASC, p.page_number ASC
    ), '[]'::jsonb)
    INTO v_res
    FROM public.amharic_note_pages p
    JOIN public.amharic_notes an ON an.id = p.note_id
    WHERE p.course_code = v_code
      AND p.is_published = true
      AND an.is_published = true;

    RETURN v_res;
END;


-- Function: record_content_activity

DECLARE
    v_user_id uuid := auth.uid();
    v_target_id uuid := p_item_id;
    v_dur integer := GREATEST(0, COALESCE(p_duration_seconds, 0));
    v_prog integer := GREATEST(0, COALESCE(p_progress_seconds, 0));
    v_pct smallint := 0;
    v_ev text := LOWER(TRIM(COALESCE(p_event, 'open')));
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
    END IF;

    IF v_target_id IS NULL AND p_source_table IS NOT NULL AND p_source_id IS NOT NULL THEN
        SELECT sci.id, COALESCE(NULLIF(v_dur, 0), sci.duration_seconds, 0)
        INTO v_target_id, v_dur
        FROM public.study_content_items sci
        WHERE sci.source_table = p_source_table
          AND sci.source_id = p_source_id
          AND sci.sub_key = COALESCE(p_sub_key, '')
          AND sci.is_active = true
        LIMIT 1;
    END IF;

    IF v_target_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'item_not_indexed');
    END IF;

    IF v_ev = 'complete' THEN
        v_pct := 100;
        IF v_dur > 0 AND v_prog < v_dur THEN
            v_prog := v_dur;
        END IF;
    ELSIF v_dur > 0 THEN
        v_pct := LEAST(100, GREATEST(0, ROUND((v_prog::numeric / v_dur::numeric) * 100)))::smallint;
    END IF;

    INSERT INTO public.user_content_activity (
        user_id, item_id, progress_seconds, duration_seconds, progress_pct,
        is_completed, open_count, impression_count, skip_count,
        last_opened_at, completed_at, updated_at
    ) VALUES (
        v_user_id,
        v_target_id,
        v_prog,
        v_dur,
        v_pct,
        (v_ev = 'complete' OR v_pct >= 92),
        CASE WHEN v_ev = 'open' THEN 1 ELSE 0 END,
        CASE WHEN v_ev = 'impression' THEN 1 ELSE 0 END,
        CASE WHEN v_ev = 'skip' THEN 1 ELSE 0 END,
        CASE WHEN v_ev IN ('open', 'progress', 'complete') THEN now() ELSE NULL END,
        CASE WHEN (v_ev = 'complete' OR v_pct >= 92) THEN now() ELSE NULL END,
        now()
    )
    ON CONFLICT (user_id, item_id) DO UPDATE SET
        progress_seconds = CASE
            WHEN v_ev IN ('progress', 'complete') THEN GREATEST(user_content_activity.progress_seconds, EXCLUDED.progress_seconds)
            ELSE user_content_activity.progress_seconds
        END,
        duration_seconds = CASE
            WHEN EXCLUDED.duration_seconds > 0 THEN EXCLUDED.duration_seconds
            ELSE user_content_activity.duration_seconds
        END,
        progress_pct = CASE
            WHEN user_content_activity.is_completed THEN 100
            WHEN v_ev = 'complete' THEN 100
            WHEN v_ev = 'progress' THEN GREATEST(user_content_activity.progress_pct, EXCLUDED.progress_pct)
            ELSE user_content_activity.progress_pct
        END,
        is_completed = user_content_activity.is_completed OR EXCLUDED.is_completed,
        completed_at = COALESCE(user_content_activity.completed_at, EXCLUDED.completed_at),
        open_count = user_content_activity.open_count + CASE WHEN v_ev = 'open' THEN 1 ELSE 0 END,
        impression_count = user_content_activity.impression_count + CASE WHEN v_ev = 'impression' THEN 1 ELSE 0 END,
        skip_count = user_content_activity.skip_count + CASE WHEN v_ev = 'skip' THEN 1 ELSE 0 END,
        last_opened_at = CASE
            WHEN v_ev IN ('open', 'progress', 'complete') THEN now()
            ELSE user_content_activity.last_opened_at
        END,
        updated_at = now();

    RETURN jsonb_build_object('ok', true, 'item_id', v_target_id);
END;


-- Function: get_related_study_feed

DECLARE
    v_user_id uuid := auth.uid();
    v_is_pro boolean := public.is_current_user_pro();
    v_limit integer := GREATEST(4, LEAST(COALESCE(p_limit, 16), 40));
    v_cur public.study_content_items%ROWTYPE;
    v_has_cur boolean := false;
    v_course text := public.norm_study_course_code(p_course_code);
    v_ch_num integer := p_chapter_num;
    v_up_next jsonb := NULL;
    v_up_next_id uuid := NULL;
    v_weak_terms text[] := '{}';
    v_weak_chapters integer[] := '{}';
    v_pool jsonb := '[]'::jsonb;
    v_selected jsonb := '[]'::jsonb;
    v_picked_ids uuid[] := '{}';
    v_last_type text := '';
    v_type_counts jsonb := '{}'::jsonb;
    v_pick jsonb;
    v_best_idx integer;
    v_best_eff real;
    v_i integer;
    v_cand jsonb;
    v_cand_id uuid;
    v_cand_type text;
    v_cand_score real;
    v_seen_type_cnt integer;
    v_eff real;
    v_pool_len integer;
BEGIN
    -- 1. Resolve current item if indexed
    IF p_source_table IS NOT NULL AND p_source_id IS NOT NULL THEN
        SELECT sci.*
        INTO v_cur
        FROM public.study_content_items sci
        WHERE sci.source_table = p_source_table
          AND sci.source_id = p_source_id
          AND sci.sub_key = COALESCE(p_sub_key, '')
          AND sci.is_active = true
        LIMIT 1;
        IF FOUND THEN
            v_has_cur := true;
            v_course := v_cur.course_code;
            v_ch_num := COALESCE(v_cur.chapter_num, v_ch_num);
        END IF;
    END IF;

    -- 2. Collect student's real weak topics & mistakes in this course
    IF v_user_id IS NOT NULL AND v_course <> '' THEN
        WITH weak_from_attempts AS (
            SELECT LOWER(TRIM(uqa.topic_tag)) AS term
            FROM public.user_question_attempts uqa
            WHERE uqa.user_id = v_user_id
              AND public.norm_study_course_code(uqa.course_code) = v_course
              AND uqa.attempted_at >= now() - interval '45 days'
              AND NULLIF(TRIM(uqa.topic_tag), '') IS NOT NULL
            GROUP BY LOWER(TRIM(uqa.topic_tag))
            HAVING (COUNT(*) FILTER (WHERE uqa.is_correct = false)) >= 1
               AND ((COUNT(*) FILTER (WHERE uqa.is_correct = true))::float / GREATEST(1, COUNT(*))) < 0.72
            ORDER BY COUNT(*) FILTER (WHERE uqa.is_correct = false) DESC
            LIMIT 10
        ),
        weak_from_mistakes AS (
            SELECT LOWER(TRIM(umf.reference_info)) AS term
            FROM public.user_mistake_flashcards umf
            WHERE umf.user_id = v_user_id
              AND public.norm_study_course_code(umf.course_code) = v_course
              AND NULLIF(TRIM(umf.reference_info), '') IS NOT NULL
            ORDER BY umf.created_at DESC
            LIMIT 8
        )
        SELECT COALESCE(array_agg(DISTINCT t.term), '{}')
        INTO v_weak_terms
        FROM (
            SELECT term FROM weak_from_attempts
            UNION
            SELECT term FROM weak_from_mistakes
        ) t
        WHERE length(t.term) >= 3;

        SELECT COALESCE(array_agg(DISTINCT cf.chapter_num), '{}')
        INTO v_weak_chapters
        FROM public.user_flashcard_srs srs
        JOIN public.course_flashcards cf ON cf.id = srs.card_id
        WHERE srs.user_id = v_user_id
          AND public.norm_study_course_code(cf.course_code) = v_course
          AND cf.chapter_num IS NOT NULL
          AND (srs.lapses >= 1 OR (srs.state = 'learning' AND srs.next_review_at <= now()))
        LIMIT 8;
    END IF;

    -- 3. Pin "Up Next" (next sequential episode or section in the same chapter)
    IF v_has_cur AND v_cur.item_type IN ('micro_episode', 'book_audio_section') THEN
        SELECT
            sci.id,
            jsonb_build_object(
                'id', sci.id,
                'item_type', sci.item_type,
                'source_table', sci.source_table,
                'source_id', sci.source_id,
                'sub_key', sci.sub_key,
                'course_code', sci.course_code,
                'chapter_num', sci.chapter_num,
                'chapter_title', sci.chapter_title,
                'section_tag', sci.section_tag,
                'title', sci.title,
                'subtitle', sci.subtitle,
                'thumbnail_url', sci.thumbnail_url,
                'duration_seconds', sci.duration_seconds,
                'deep_link', sci.deep_link,
                'primary_badge', 'up_next',
                'is_locked', false,
                'is_completed', COALESCE(uca.is_completed, false),
                'progress_pct', COALESCE(uca.progress_pct, 0),
                'reasons', jsonb_build_array('up_next')
            )
        INTO v_up_next_id, v_up_next
        FROM public.study_content_items sci
        LEFT JOIN public.user_content_activity uca
          ON uca.user_id = v_user_id AND uca.item_id = sci.id
        WHERE sci.is_active = true
          AND sci.id <> v_cur.id
          AND sci.course_code = v_cur.course_code
          AND sci.item_type = v_cur.item_type
          AND (
              (sci.chapter_num = v_cur.chapter_num AND COALESCE(sci.section_order, 0) > COALESCE(v_cur.section_order, 0))
              OR (v_cur.chapter_num IS NOT NULL AND sci.chapter_num > v_cur.chapter_num)
          )
        ORDER BY
            CASE WHEN sci.chapter_num = v_cur.chapter_num THEN 0 ELSE 1 END ASC,
            sci.chapter_num ASC NULLS LAST,
            sci.section_order ASC NULLS LAST
        LIMIT 1;
    END IF;

    -- 4. Build 4-Tier Scored Candidate Pool (never empty!)
    WITH gated_fc_chapters AS (
        SELECT
            public.norm_study_course_code(bfp.course_code) AS cc,
            bfp.chapter_title AS ch_title,
            (row_number() OVER (PARTITION BY public.norm_study_course_code(bfp.course_code) ORDER BY MIN(bfp.start_page) ASC) - 1) AS ch_idx,
            COUNT(*) OVER (PARTITION BY public.norm_study_course_code(bfp.course_code)) AS total_ch
        FROM public.book_flashcard_progress bfp
        WHERE bfp.cards_generated > 0
          AND (v_course = '' OR public.norm_study_course_code(bfp.course_code) = v_course)
        GROUP BY public.norm_study_course_code(bfp.course_code), bfp.chapter_title
    ),
    base_candidates AS (
        SELECT
            sci.id,
            sci.item_type,
            sci.source_table,
            sci.source_id,
            sci.sub_key,
            sci.course_code,
            sci.chapter_num,
            sci.chapter_title,
            sci.section_tag,
            sci.section_order,
            sci.title,
            sci.subtitle,
            sci.thumbnail_url,
            sci.duration_seconds,
            sci.deep_link,
            sci.meta,
            sci.search_text,
            sci.keywords,
            scl.score AS link_score,
            COALESCE(scl.reasons, '[]'::jsonb) AS link_reasons,
            COALESCE(uca.is_completed, false) AS is_completed,
            COALESCE(uca.progress_pct, 0) AS progress_pct,
            COALESCE(uca.skip_count, 0) AS skip_count,
            COALESCE(uca.impression_count, 0) AS impression_count,
            (
                (cardinality(v_weak_terms) > 0 AND EXISTS (
                    SELECT 1 FROM unnest(v_weak_terms) wt
                    WHERE sci.search_text LIKE '%' || wt || '%'
                       OR EXISTS (SELECT 1 FROM unnest(sci.keywords) kw WHERE kw LIKE '%' || wt || '%')
                ))
                OR (sci.chapter_num IS NOT NULL AND sci.chapter_num = ANY(v_weak_chapters))
            ) AS is_weak_spot,
            CASE
                WHEN v_is_pro THEN false
                WHEN sci.item_type = 'amharic_note' THEN public.is_amharic_note_page_locked(
                    COALESCE(sci.chapter_num, 1),
                    COALESCE((sci.meta->>'page_number')::int, 1),
                    CASE WHEN sci.meta ? 'chapter_free_override' AND sci.meta->>'chapter_free_override' IS NOT NULL THEN (sci.meta->>'chapter_free_override')::boolean ELSE NULL END,
                    CASE WHEN sci.meta ? 'page_free_override' AND sci.meta->>'page_free_override' IS NOT NULL THEN (sci.meta->>'page_free_override')::boolean ELSE NULL END,
                    false
                )
                WHEN sci.item_type = 'cheat_sheet' THEN public.is_cheat_sheet_page_locked(
                    COALESCE(sci.chapter_num, 1),
                    COALESCE((sci.meta->>'page_number')::int, 1),
                    CASE WHEN sci.meta ? 'chapter_free_override' AND sci.meta->>'chapter_free_override' IS NOT NULL THEN (sci.meta->>'chapter_free_override')::boolean ELSE NULL END,
                    CASE WHEN sci.meta ? 'page_free_override' AND sci.meta->>'page_free_override' IS NOT NULL THEN (sci.meta->>'page_free_override')::boolean ELSE NULL END,
                    false
                )
                WHEN sci.item_type = 'flashcard_group' THEN COALESCE((
                    SELECT (g.ch_idx >= (g.total_ch - LEAST(g.total_ch - 1, CEIL(g.total_ch * 0.7)::int)))
                    FROM gated_fc_chapters g
                    WHERE g.cc = sci.course_code AND g.ch_title = sci.chapter_title
                    LIMIT 1
                ), false)
                ELSE false
            END AS is_locked,
            CASE
                WHEN scl.to_item_id IS NOT NULL THEN 1
                WHEN (v_course <> '' AND sci.course_code = v_course AND v_ch_num IS NOT NULL AND sci.chapter_num = v_ch_num) THEN 3
                WHEN (v_course <> '' AND sci.course_code = v_course) THEN 4
                ELSE 5
            END AS tier
        FROM public.study_content_items sci
        LEFT JOIN public.study_content_links scl
          ON v_has_cur AND scl.from_item_id = v_cur.id AND scl.to_item_id = sci.id
        LEFT JOIN public.user_content_activity uca
          ON uca.user_id = v_user_id AND uca.item_id = sci.id
        WHERE sci.is_active = true
          AND (NOT v_has_cur OR sci.id <> v_cur.id)
          AND (v_up_next_id IS NULL OR sci.id <> v_up_next_id)
          AND NOT (sci.item_type = ANY(COALESCE(p_exclude_types, '{}')))
          AND (
              scl.to_item_id IS NOT NULL
              OR (v_course <> '' AND sci.course_code = v_course)
              OR (v_course = '')
          )
    ),
    scored_pool AS (
        SELECT
            bc.*,
            (
                CASE
                    WHEN bc.link_score IS NOT NULL THEN (bc.link_score * 100.0)
                    WHEN bc.tier = 3 THEN 42.0
                    WHEN bc.tier = 4 THEN 24.0
                    ELSE 10.0
                END
                + CASE
                    WHEN bc.is_completed AND NOT bc.is_weak_spot THEN -26.0
                    WHEN bc.progress_pct >= 5 AND NOT bc.is_completed THEN 14.0
                    WHEN NOT bc.is_completed THEN 22.0
                    ELSE 0.0
                END
                + CASE WHEN bc.is_weak_spot THEN 28.0 ELSE 0.0 END
                + CASE
                    WHEN (v_has_cur AND v_cur.item_type = 'micro_episode' AND bc.item_type = 'book_audio_section') THEN 9.0
                    WHEN (v_has_cur AND v_cur.item_type = 'micro_episode' AND bc.item_type IN ('amharic_note', 'cheat_sheet')) THEN 5.0
                    ELSE 0.0
                END
                - LEAST(18.0, bc.skip_count * 6.0)
                - LEAST(10.0, GREATEST(0, bc.impression_count - 2) * 2.0)
                - CASE WHEN bc.is_locked THEN 4.0 ELSE 0.0 END
            )::real AS rank_score,
            CASE
                WHEN bc.is_weak_spot THEN 'weak_spot'
                WHEN bc.progress_pct >= 5 AND NOT bc.is_completed THEN 'resume'
                WHEN v_has_cur AND v_cur.item_type = 'micro_episode' AND bc.item_type = 'book_audio_section' AND COALESCE(bc.link_score, 0) >= 0.25 THEN 'go_deeper'
                WHEN bc.tier = 1 THEN 'related'
                WHEN bc.tier = 3 THEN 'same_chapter'
                ELSE 'explore'
            END AS primary_badge
        FROM base_candidates bc
        ORDER BY rank_score DESC, bc.chapter_num ASC NULLS LAST, bc.section_order ASC NULLS LAST
        LIMIT GREATEST(v_limit * 4, 48)
    )
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', sp.id,
            'item_type', sp.item_type,
            'source_table', sp.source_table,
            'source_id', sp.source_id,
            'sub_key', sp.sub_key,
            'course_code', sp.course_code,
            'chapter_num', sp.chapter_num,
            'chapter_title', sp.chapter_title,
            'section_tag', sp.section_tag,
            'title', sp.title,
            'subtitle', sp.subtitle,
            'thumbnail_url', sp.thumbnail_url,
            'duration_seconds', sp.duration_seconds,
            'deep_link', sp.deep_link,
            'primary_badge', sp.primary_badge,
            'is_locked', sp.is_locked,
            'is_completed', sp.is_completed,
            'progress_pct', sp.progress_pct,
            'is_weak_spot', sp.is_weak_spot,
            'score', ROUND(sp.rank_score::numeric, 2),
            'reasons', CASE
                WHEN sp.is_weak_spot THEN sp.link_reasons || jsonb_build_array('weak_spot')
                ELSE sp.link_reasons
            END
        )
    ), '[]'::jsonb)
    INTO v_pool
    FROM scored_pool sp;

    -- 5. Spotify/YouTube Format Diversity Re-Ranker (prevents 8 identical types in a row)
    v_pool_len := jsonb_array_length(v_pool);
    WHILE jsonb_array_length(v_selected) < v_limit AND array_length(v_picked_ids, 1) IS DISTINCT FROM v_pool_len LOOP
        v_best_idx := -1;
        v_best_eff := -999999.0;

        FOR v_i IN 0 .. (v_pool_len - 1) LOOP
            v_cand := v_pool->v_i;
            v_cand_id := (v_cand->>'id')::uuid;
            IF v_cand_id = ANY(v_picked_ids) THEN
                CONTINUE;
            END IF;

            v_cand_type := v_cand->>'item_type';
            v_cand_score := (v_cand->>'score')::real;
            v_seen_type_cnt := COALESCE((v_type_counts->>v_cand_type)::int, 0);

            v_eff := v_cand_score
                - CASE WHEN v_cand_type = v_last_type THEN 16.0 ELSE 0.0 END
                - (v_seen_type_cnt * 7.5);

            IF v_eff > v_best_eff THEN
                v_best_eff := v_eff;
                v_best_idx := v_i;
            END IF;
        END LOOP;

        EXIT WHEN v_best_idx = -1;

        v_pick := v_pool->v_best_idx;
        v_selected := v_selected || jsonb_build_array(v_pick);
        v_picked_ids := array_append(v_picked_ids, (v_pick->>'id')::uuid);
        v_last_type := v_pick->>'item_type';
        v_type_counts := jsonb_set(
            v_type_counts,
            ARRAY[v_last_type],
            to_jsonb(COALESCE((v_type_counts->>v_last_type)::int, 0) + 1),
            true
        );
    END LOOP;

    RETURN jsonb_build_object(
        'current_item_id', CASE WHEN v_has_cur THEN v_cur.id ELSE NULL END,
        'up_next', v_up_next,
        'items', v_selected,
        'weak_topic_count', COALESCE(array_length(v_weak_terms, 1), 0)
    );
END;


-- Function: get_cheat_sheet_chapters

DECLARE
    v_code text := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g'));
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', cs.id,
            'course_code', cs.course_code,
            'chapter_num', cs.chapter_num,
            'chapter_title', cs.chapter_title,
            'total_pages', COALESCE(pg_stats.page_count, cs.total_pages),
            'free_pages', COALESCE(pg_stats.free_count, 0),
            'locked_pages', COALESCE(pg_stats.locked_count, 0),
            'section_count', COALESCE(pg_stats.section_count, 0),
            'plan_summary', cs.plan_summary,
            'thumbnail_svg', cs.thumbnail_svg,
            'updated_at', cs.updated_at
        ) ORDER BY cs.chapter_num ASC
    ), '[]'::jsonb)
    INTO v_res
    FROM public.cheat_sheets cs
    LEFT JOIN LATERAL (
        SELECT
            COUNT(*)::int AS page_count,
            COUNT(*) FILTER (WHERE NOT public.is_cheat_sheet_page_locked(cs.chapter_num, p.page_number, cs.is_free_override, p.is_free_override, v_is_pro))::int AS free_count,
            COUNT(*) FILTER (WHERE public.is_cheat_sheet_page_locked(cs.chapter_num, p.page_number, cs.is_free_override, p.is_free_override, v_is_pro))::int AS locked_count,
            COUNT(DISTINCT NULLIF(p.section_id, ''))::int AS section_count
        FROM public.cheat_sheet_pages p
        WHERE p.sheet_id = cs.id AND p.is_published = true
    ) pg_stats ON true
    WHERE cs.course_code = v_code
      AND cs.is_published = true;

    RETURN v_res;
END;


-- Function: search_cheat_sheets

DECLARE
    v_q text := LOWER(TRIM(COALESCE(p_query, '')));
    v_type text := NULLIF(LOWER(TRIM(COALESCE(p_page_type, ''))), '');
    v_code text := CASE WHEN p_course_code IS NULL OR TRIM(p_course_code) = '' THEN NULL ELSE UPPER(REGEXP_REPLACE(TRIM(p_course_code), '\s+', '_', 'g')) END;
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    IF v_q = '' AND v_type IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'id', p.id,
            'course_code', p.course_code,
            'chapter_num', p.chapter_num,
            'chapter_title', cs.chapter_title,
            'page_number', p.page_number,
            'page_type', p.page_type,
            'section_id', p.section_id,
            'section_title', p.section_title,
            'short_title', p.short_title,
            'book_pages', p.book_pages,
            'keywords', p.keywords,
            'thumbnail_svg', COALESCE(p.thumbnail_svg, cs.thumbnail_svg),
            'is_locked', public.is_cheat_sheet_page_locked(cs.chapter_num, p.page_number, cs.is_free_override, p.is_free_override, v_is_pro)
        ) AS item
        FROM public.cheat_sheet_pages p
        JOIN public.cheat_sheets cs ON cs.id = p.sheet_id
        WHERE p.is_published = true
          AND cs.is_published = true
          AND (v_code IS NULL OR p.course_code = v_code)
          AND (v_type IS NULL OR LOWER(COALESCE(p.page_type, 'sheet')) = v_type)
          AND (
              v_q = ''
              OR LOWER(p.short_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_id) LIKE '%' || v_q || '%'
              OR LOWER(cs.chapter_title) LIKE '%' || v_q || '%'
              OR LOWER(p.course_code) LIKE '%' || v_q || '%'
              OR EXISTS (
                  SELECT 1 FROM unnest(p.keywords) kw
                  WHERE LOWER(kw) LIKE '%' || v_q || '%'
              )
          )
        ORDER BY p.course_code ASC, p.chapter_num ASC, p.page_number ASC
        LIMIT GREATEST(1, LEAST(p_limit, 60))
    ) sub;

    RETURN v_res;
END;


-- Function: search_amharic_notes

DECLARE
    v_q text := LOWER(TRIM(COALESCE(p_query, '')));
    v_type text := NULLIF(LOWER(TRIM(COALESCE(p_page_type, ''))), '');
    v_code text := CASE WHEN p_course_code IS NULL OR TRIM(p_course_code) = '' THEN NULL ELSE UPPER(REGEXP_REPLACE(TRIM(p_course_code), '\s+', '_', 'g')) END;
    v_is_pro boolean := public.is_current_user_pro();
    v_res jsonb;
BEGIN
    IF v_q = '' AND v_type IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT jsonb_build_object(
            'id', p.id,
            'course_code', p.course_code,
            'chapter_num', p.chapter_num,
            'chapter_title', an.chapter_title,
            'page_number', p.page_number,
            'page_type', p.page_type,
            'section_id', p.section_id,
            'section_title', p.section_title,
            'short_title', p.short_title,
            'book_pages', p.book_pages,
            'keywords', p.keywords,
            'thumbnail_svg', COALESCE(p.thumbnail_svg, an.thumbnail_svg),
            'is_locked', public.is_amharic_note_page_locked(an.chapter_num, p.page_number, an.is_free_override, p.is_free_override, v_is_pro)
        ) AS item
        FROM public.amharic_note_pages p
        JOIN public.amharic_notes an ON an.id = p.note_id
        WHERE p.is_published = true
          AND an.is_published = true
          AND (v_code IS NULL OR p.course_code = v_code)
          AND (v_type IS NULL OR LOWER(COALESCE(p.page_type, 'sheet')) = v_type)
          AND (
              v_q = ''
              OR LOWER(p.short_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_title) LIKE '%' || v_q || '%'
              OR LOWER(p.section_id) LIKE '%' || v_q || '%'
              OR LOWER(an.chapter_title) LIKE '%' || v_q || '%'
              OR LOWER(p.course_code) LIKE '%' || v_q || '%'
              OR EXISTS (
                  SELECT 1 FROM unnest(p.keywords) kw
                  WHERE LOWER(kw) LIKE '%' || v_q || '%'
              )
          )
        ORDER BY p.course_code ASC, p.chapter_num ASC, p.page_number ASC
        LIMIT GREATEST(1, LEAST(p_limit, 60))
    ) sub;

    RETURN v_res;
END;


-- Function: acquire_study_summary_jobs

DECLARE
    v_now timestamptz := now();
    v_ids uuid[];
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Access Denied: service_role authorization required.';
    END IF;

    SELECT array_agg(sub.id)
    INTO v_ids
    FROM (
        SELECT sci.id
        FROM public.study_content_items sci
        WHERE sci.is_active = true
          AND (sci.summary IS NULL OR btrim(sci.summary) = '')
          AND (
              sci.summary_status = 'pending'
              OR (sci.summary_status = 'failed' AND sci.summary_attempts < 5)
              OR (sci.summary_status = 'processing' AND (sci.summary_locked_until IS NULL OR sci.summary_locked_until < v_now))
          )
        ORDER BY
            CASE WHEN sci.summary_status = 'pending' THEN 0 ELSE 1 END ASC,
            sci.summary_attempts ASC,
            sci.course_code ASC,
            sci.chapter_num ASC NULLS LAST,
            sci.section_order ASC NULLS LAST
        LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 6), 15))
        FOR UPDATE SKIP LOCKED
    ) sub;

    IF v_ids IS NULL OR array_length(v_ids, 1) IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    UPDATE public.study_content_items sci
    SET
        summary_status = 'processing',
        summary_locked_until = v_now + interval '3 minutes',
        summary_attempts = sci.summary_attempts + 1,
        updated_at = v_now
    WHERE sci.id = ANY(v_ids)
    RETURNING sci.*;
END;


-- Function: search_miron_study_resources

DECLARE
    v_course text := NULLIF(UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_course_code, '')), '\s+', '_', 'g')), '');
    v_q text := LOWER(TRIM(COALESCE(p_query, '')));
    v_terms text[];
    v_images jsonb := '[]'::jsonb;
    v_materials jsonb := '[]'::jsonb;
BEGIN
    SELECT COALESCE(array_agg(DISTINCT tok), '{}')
    INTO v_terms
    FROM (
        SELECT LOWER(TRIM(k)) AS tok
        FROM unnest(COALESCE(p_keywords, '{}')) AS k
        WHERE length(TRIM(k)) >= 3
        UNION
        SELECT LOWER(w) AS tok
        FROM regexp_split_to_table(regexp_replace(v_q, '[^a-z0-9\s]+', ' ', 'gi'), '\s+') AS w
        WHERE length(w) >= 3
          AND w NOT IN ('the','and','for','with','from','that','this','what','how','why','chapter','unit','lesson','about','explain','study','help','comparison','summary','compare','tell','give','differences','between','including','examples','identify')
    ) t;

    -- 1. Rich Visual Diagrams from micro_lesson_images (filename + prompt_json.prompt + bounds_json.nodes)
    IF p_want_images AND (v_course IS NOT NULL OR cardinality(v_terms) > 0) THEN
        WITH img_base AS (
            SELECT
                mli.id::text AS id,
                mli.course_code,
                mli.chapter_number,
                mli.section_id,
                mli.section_title,
                mli.filename,
                mli.image_url,
                COALESCE(NULLIF(TRIM(mli.prompt_json->>'prompt'), ''), '') AS image_desc,
                COALESCE((
                    SELECT string_agg(
                        TRIM(COALESCE(nd->>'label', '') || CASE WHEN NULLIF(TRIM(nd->>'summary'), '') IS NOT NULL THEN ': ' || LEFT(TRIM(nd->>'summary'), 140) ELSE '' END),
                        ' | '
                    )
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(mli.bounds_json->'nodes') = 'array' THEN mli.bounds_json->'nodes' ELSE '[]'::jsonb END
                    ) AS nd
                ), '') AS visual_labels,
                COALESCE(mli.keywords, '{}') AS kw_arr
            FROM public.micro_lesson_images mli
            WHERE mli.image_url IS NOT NULL
              AND TRIM(mli.image_url) <> ''
              AND (v_course IS NULL OR UPPER(REGEXP_REPLACE(TRIM(COALESCE(mli.course_code, '')), '\s+', '_', 'g')) = v_course)
        ),
        scored_imgs AS (
            SELECT
                ib.*,
                (
                    CASE WHEN v_q <> '' AND LOWER(REPLACE(COALESCE(ib.filename, ''), '_', ' ')) LIKE '%' || v_q || '%' THEN 4.0 ELSE 0.0 END
                    + CASE WHEN v_q <> '' AND LOWER(ib.image_desc) LIKE '%' || v_q || '%' THEN 3.5 ELSE 0.0 END
                    + COALESCE((
                        SELECT SUM(
                            GREATEST(
                                CASE WHEN LOWER(REPLACE(COALESCE(ib.filename, ''), '_', ' ')) LIKE '%' || tm || '%' THEN 3.0 ELSE 0.0 END,
                                CASE WHEN LOWER(ib.image_desc || ' ' || ib.visual_labels) LIKE '%' || tm || '%' THEN 2.2 ELSE 0.0 END,
                                CASE WHEN EXISTS (SELECT 1 FROM unnest(ib.kw_arr) kw WHERE LOWER(kw) = tm) THEN 1.8 ELSE 0.0 END,
                                CASE WHEN LOWER(COALESCE(ib.section_title, '')) LIKE '%' || tm || '%' THEN 1.2 ELSE 0.0 END
                            )
                        )
                        FROM unnest(v_terms) tm
                    ), 0.0)
                )::numeric AS topic_score
            FROM img_base ib
        )
        SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
                'id', si.id,
                'course_code', si.course_code,
                'chapter_number', si.chapter_number,
                'section_id', si.section_id,
                'section_title', si.section_title,
                'filename', si.filename,
                'image_url', si.image_url,
                'image_desc', si.image_desc,
                'visual_labels', LEFT(si.visual_labels, 600),
                'caption', COALESCE(
                    NULLIF(TRIM(INITCAP(REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(si.filename, ''), '^ch\d+_sc\d+_', '', 'i'), '_+', ' ', 'g'))), ''),
                    NULLIF(TRIM(si.section_title), ''),
                    'Textbook Diagram'
                ),
                'score', ROUND(si.topic_score, 2)
            )
        ), '[]'::jsonb)
        INTO v_images
        FROM (
            SELECT *
            FROM scored_imgs
            WHERE topic_score >= 2.0
            ORDER BY topic_score DESC, chapter_number ASC NULLS LAST, id ASC
            LIMIT GREATEST(1, LEAST(COALESCE(p_max_images, 6), 8))
        ) si;
    END IF;

    -- 2. Matching Study Materials from study_content_items
    IF p_want_materials AND (v_course IS NOT NULL OR cardinality(v_terms) > 0) THEN
        WITH scored_items AS (
            SELECT
                sci.id,
                sci.item_type,
                sci.source_table,
                sci.source_id,
                sci.sub_key,
                sci.course_code,
                sci.chapter_num,
                sci.chapter_title,
                sci.section_tag,
                sci.title,
                sci.subtitle,
                sci.summary,
                sci.thumbnail_url,
                sci.duration_seconds,
                sci.deep_link,
                (
                    CASE WHEN v_q <> '' AND LOWER(COALESCE(sci.title, '')) LIKE '%' || v_q || '%' THEN 4.0 ELSE 0.0 END
                    + CASE WHEN v_q <> '' AND LOWER(COALESCE(sci.chapter_title, '')) LIKE '%' || v_q || '%' THEN 2.0 ELSE 0.0 END
                    + COALESCE((
                        SELECT SUM(
                            GREATEST(
                                CASE WHEN EXISTS (SELECT 1 FROM unnest(COALESCE(sci.keywords, '{}')) kw WHERE LOWER(kw) = tm) THEN 2.6 ELSE 0.0 END,
                                CASE WHEN EXISTS (SELECT 1 FROM unnest(COALESCE(sci.keywords, '{}')) kw WHERE LOWER(kw) LIKE '%' || tm || '%') THEN 1.5 ELSE 0.0 END,
                                CASE WHEN LOWER(COALESCE(sci.title, '')) LIKE '%' || tm || '%' THEN 1.9 ELSE 0.0 END,
                                CASE WHEN LOWER(COALESCE(sci.summary, '')) LIKE '%' || tm || '%' THEN 1.0 ELSE 0.0 END,
                                CASE WHEN LOWER(COALESCE(sci.search_text, '')) LIKE '%' || tm || '%' THEN 0.7 ELSE 0.0 END
                            )
                        )
                        FROM unnest(v_terms) tm
                    ), 0.0)
                )::numeric AS topic_score
            FROM public.study_content_items sci
            WHERE sci.is_active = true
              AND (v_course IS NULL OR sci.course_code = v_course)
        ),
        ranked_by_type AS (
            SELECT
                si.*,
                row_number() OVER (PARTITION BY si.item_type ORDER BY si.topic_score DESC, si.chapter_num ASC NULLS LAST) AS type_rn
            FROM scored_items si
            WHERE si.topic_score >= 2.2
        )
        SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
                'id', rm.id,
                'item_type', rm.item_type,
                'source_table', rm.source_table,
                'source_id', rm.source_id,
                'sub_key', rm.sub_key,
                'course_code', rm.course_code,
                'chapter_num', rm.chapter_num,
                'chapter_title', rm.chapter_title,
                'section_tag', rm.section_tag,
                'title', rm.title,
                'subtitle', rm.subtitle,
                'thumbnail_url', rm.thumbnail_url,
                'duration_seconds', rm.duration_seconds,
                'deep_link', rm.deep_link,
                'score', ROUND(rm.topic_score, 2)
            )
        ), '[]'::jsonb)
        INTO v_materials
        FROM (
            SELECT *
            FROM ranked_by_type
            ORDER BY (type_rn = 1) DESC, topic_score DESC, chapter_num ASC NULLS LAST
            LIMIT GREATEST(1, LEAST(COALESCE(p_max_materials, 4), 6))
        ) rm;
    END IF;

    RETURN jsonb_build_object(
        'images', v_images,
        'materials', v_materials
    );
END;


-- Function: acquire_study_thumbnail_jobs

DECLARE
    v_now timestamptz := now();
    v_ids uuid[];
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Access Denied: service_role authorization required.';
    END IF;

    SELECT array_agg(sub.id)
    INTO v_ids
    FROM (
        SELECT sci.id
        FROM public.study_content_items sci
        WHERE sci.is_active = true
          AND sci.item_type = 'book_audio_section'
          AND (sci.thumbnail_url IS NULL OR btrim(sci.thumbnail_url) = '')
          AND (
              COALESCE(sci.meta->>'thumb_status', 'pending') = 'pending'
              OR (
                  sci.meta->>'thumb_status' = 'failed'
                  AND COALESCE((sci.meta->>'thumb_attempts')::int, 0) < 5
              )
              OR (
                  sci.meta->>'thumb_status' = 'processing'
                  AND (
                      sci.meta->>'thumb_locked_until' IS NULL
                      OR (sci.meta->>'thumb_locked_until')::timestamptz < v_now
                  )
              )
          )
        ORDER BY
            CASE WHEN COALESCE(sci.meta->>'thumb_status', 'pending') = 'pending' THEN 0 ELSE 1 END ASC,
            COALESCE((sci.meta->>'thumb_attempts')::int, 0) ASC,
            sci.course_code ASC,
            sci.chapter_num ASC NULLS LAST,
            sci.section_order ASC NULLS LAST
        LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 8), 25))
        FOR UPDATE SKIP LOCKED
    ) sub;

    IF v_ids IS NULL OR array_length(v_ids, 1) IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    UPDATE public.study_content_items sci
    SET
        meta = COALESCE(sci.meta, '{}'::jsonb) || jsonb_build_object(
            'thumb_status', 'processing',
            'thumb_locked_until', (v_now + interval '3 minutes')::text,
            'thumb_attempts', COALESCE((sci.meta->>'thumb_attempts')::int, 0) + 1
        ),
        updated_at = v_now
    WHERE sci.id = ANY(v_ids)
    RETURNING sci.*;
END;


-- Function: save_book_audio_section_thumbnail

DECLARE
    v_now timestamptz := now();
    v_idx integer := GREATEST(0, COALESCE(p_section_index, 0));
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Access Denied: service_role authorization required.';
    END IF;

    UPDATE public.book_audio_lessons bal
    SET
        sections_manifest = CASE
            WHEN jsonb_typeof(bal.sections_manifest) = 'array'
                 AND jsonb_array_length(bal.sections_manifest) > v_idx
            THEN jsonb_set(
                bal.sections_manifest,
                ARRAY[v_idx::text, 'thumbnail_svg'],
                to_jsonb(p_svg),
                true
            )
            WHEN v_idx = 0 AND (
                bal.sections_manifest IS NULL
                OR jsonb_typeof(bal.sections_manifest) <> 'array'
                OR jsonb_array_length(bal.sections_manifest) = 0
            )
            THEN jsonb_build_array(
                jsonb_build_object(
                    'section_tag', '',
                    'title', COALESCE(bal.section_title, 'Lecture'),
                    'start_time', 0,
                    'end_time', COALESCE(bal.duration_seconds, 1),
                    'duration', COALESCE(bal.duration_seconds, 1),
                    'thumbnail_svg', p_svg
                )
            )
            ELSE bal.sections_manifest
        END,
        updated_at = v_now
    WHERE bal.id = p_lesson_id;

    UPDATE public.study_content_items sci
    SET
        thumbnail_url = p_thumb_url,
        meta = COALESCE(sci.meta, '{}'::jsonb) || jsonb_build_object(
            'thumb_status', 'done',
            'thumb_model', p_model,
            'thumb_error', NULL,
            'thumb_locked_until', NULL,
            'thumb_updated_at', v_now::text
        ),
        updated_at = v_now
    WHERE sci.id = p_item_id;

    RETURN jsonb_build_object('ok', true);
END;


