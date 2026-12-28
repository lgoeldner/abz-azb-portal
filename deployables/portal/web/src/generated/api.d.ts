export interface paths {
    "/api/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Current user and CSRF token */
        get: operations["getMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/consent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Current consent text and version, with own acceptance time; readable before consenting */
        get: operations["getMeConsent"];
        put?: never;
        /** Accept the current consent version (409 consent_outdated for any other version); until then other API routes return 403 consent_required */
        post: operations["postMeConsent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/ballots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Current viewer’s own poll submissions, one per current ballot entry including repeatable and hidden collections; never named history or other voters */
        get: operations["getMeBallots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List collections (students: no drafts or hidden polls; ballot_count and participation editors only) */
        get: operations["getCategories"];
        put?: never;
        /** Create a collection or immediately publish a poll (admins and managers; manager creator grant and publication are atomic) */
        post: operations["postCategories"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a single-answer collection and its votes/history (admin only; 400 repeatable, 404 missing, 409 stale version) */
        delete: operations["deleteCategoriesId"];
        options?: never;
        head?: never;
        /** Update collection (admin or granted manager); poll definitions lock after first publication. A versioned sparse poll edit can change the name, description or deadline in any state. */
        patch: operations["patchCategoriesId"];
        trace?: never;
    };
    "/api/v1/categories/{id}/moderation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** List or unlist a contribution collection in the moderation centre without changing publication or decisions (admin or assigned editor) */
        put: operations["putCategoriesIdModeration"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Steckbrief directory with contributor names, own suggestions and personal approval requests */
        get: operations["getCategoriesIdSuggestions"];
        put?: never;
        /** Submit one named questionnaire for another person atomically, each answer independently reviewable */
        post: operations["postCategoriesIdSuggestions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/suggestions/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read suggestions for one other person's Steckbrief (editors only) */
        get: operations["getCategoriesIdSuggestionsReview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/suggestions/{suggestionID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Versioned editorial moderation or final personal decision on a referred suggestion */
        patch: operations["patchCategoriesIdSuggestionsSuggestionID"];
        trace?: never;
    };
    "/api/v1/submissions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List authorized submissions */
        get: operations["getSubmissions"];
        put?: never;
        /** Create idempotent contribution; multipart images only for photo collections and create atomically */
        post: operations["postSubmissions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/submissions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read authorized contribution */
        get: operations["getSubmissionsId"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit own pending contribution with optimistic concurrency; active images cannot move to a non-photo collection; editorial roles cannot change another author’s original */
        patch: operations["patchSubmissionsId"];
        trace?: never;
    };
    "/api/v1/submissions/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Transition contribution status */
        post: operations["postSubmissionsIdStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/submissions/{id}/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read contribution revision history */
        get: operations["getSubmissionsIdRevisions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/submissions/{id}/corrections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read correction requests */
        get: operations["getSubmissionsIdCorrections"];
        put?: never;
        /** Add editorial annotation with category grant (any status), or author correction request on locked contribution */
        post: operations["postSubmissionsIdCorrections"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/submissions/{id}/corrections/{correctionID}/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resolve correction request */
        post: operations["postSubmissionsIdCorrectionsCorrectionIDResolve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/submissions/{id}/attachments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Attach image to own pending contribution: photo collections, or a Steckbrief with caption naming a template slot (replaces that slot); other collection types return 400 */
        post: operations["postSubmissionsIdAttachments"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/submissions/{id}/attachments/{attachmentID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove attachment from own pending contribution; final image in a photo collection cannot be removed */
        delete: operations["deleteSubmissionsIdAttachmentsAttachmentID"];
        options?: never;
        head?: never;
        /** Edit photo caption on own pending contribution with optimistic concurrency; 400 for Steckbrief slots */
        patch: operations["patchSubmissionsIdAttachmentsAttachmentID"];
        trace?: never;
    };
    "/api/v1/attachments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read authorized original image */
        get: operations["getAttachmentsId"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/attachments/{id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read authorized image preview */
        get: operations["getAttachmentsIdPreview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Export all collected contributions by default, with optional explicit status filter (editors, repeatable only) */
        get: operations["getCategoriesIdExport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/words": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Editorial anonymous original word or phrase counts and moderation, word portraits only */
        get: operations["getCategoriesIdWords"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/words/{optionID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Grant-controlled reversible entry exclusion, correction or merge; originals and named history stay unchanged */
        patch: operations["patchCategoriesIdWordsOptionID"];
        trace?: never;
    };
    "/api/v1/categories/{id}/words/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Editorial CSV export of included effective words or phrases and distinct voter counts, word portraits only */
        get: operations["getCategoriesIdWordsExport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Publish, end, reopen, hide or show a poll (admin or manager with grant). Visibility is independent of poll state and reopening preserves the first candidate snapshot. Contribution collections retain their original status transitions. */
        post: operations["postCategoriesIdStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/ballot": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Cast a named ballot: replace current selection when one-off; append an idempotent entry when repeatable (ballot_id required) */
        put: operations["putCategoriesIdBallot"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/results": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Editorial aggregate counts (single-answer only) */
        get: operations["getCategoriesIdResults"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{id}/audit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin-only named ballot history (single-answer only) */
        get: operations["getCategoriesIdAudit"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/roster": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Verified cohort names */
        get: operations["getRoster"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/analytics": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin sign-in summaries, per-person counts and daily totals */
        get: operations["getAdminAnalytics"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/analytics/sign-ins": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin paginated timestamps of a person's successful sign-ins */
        get: operations["getAdminAnalyticsSignIns"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/analytics/participation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin participation by person and published poll, with the latest current vote time */
        get: operations["getAdminAnalyticsParticipation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin user list */
        get: operations["getAdminUsers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a commissioned or disabled user (admin): the person becomes a numbered tombstone, own contributions and ballots are removed, votes for them stay; 409 active_user, self_delete, backup_running */
        delete: operations["deleteAdminUsersId"];
        options?: never;
        head?: never;
        /** Admin status, role and grants; status changes follow the lifecycle (commissioned to active sends the invite, active to disabled, disabled to active; others 409 invalid_transition) */
        patch: operations["patchAdminUsersId"];
        trace?: never;
    };
    "/api/v1/admin/users/{id}/deletion": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Counts of contributions, files and own ballots the web delete of this user removes (admin) */
        get: operations["getAdminUsersIdDeletion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/audit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Recent administrative audit events */
        get: operations["getAdminAudit"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Backup freshness and storage */
        get: operations["getAdminStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/email-reminders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Current user reminder delivery preference */
        get: operations["getMeEmailReminders"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change own reminder preference; does not affect login email */
        patch: operations["patchMeEmailReminders"];
        trace?: never;
    };
    "/api/v1/admin/email/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin-only local quota, observed Brevo credits and worker health; never provider credentials */
        get: operations["getAdminEmailStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/email/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Admin-only versioned mail budgets and pause controls within deployment ceilings */
        patch: operations["patchAdminEmailSettings"];
        trace?: never;
    };
    "/api/v1/admin/email/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin-only paginated recipient addresses and delivery metadata; never message bodies or login links */
        get: operations["getAdminEmailMessages"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/email/messages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admin-only recipient address and sanitized delivery attempt and event history */
        get: operations["getAdminEmailMessagesId"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/email/reconcile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Admin-only rate-limited refresh of provider status and delivery events */
        post: operations["postAdminEmailReconcile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/email/reminders/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Admin-only aggregate currently eligible reminder count; never sends */
        post: operations["postAdminEmailRemindersPreview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/areas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Bereiche with default reviewers (managers and admins) */
        get: operations["getAreas"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/areas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create a Bereich (admin) */
        post: operations["postAdminAreas"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/areas/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Rename a Bereich and replace its default reviewers; reviewers must be admitted managers/admins (admin) */
        patch: operations["patchAdminAreasId"];
        trace?: never;
    };
    "/api/v1/tickets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List tickets; finished (done and approved) only with include_finished=true */
        get: operations["getTickets"];
        put?: never;
        /** Create a ticket; any editor may assign any admitted editors or nobody */
        post: operations["postTickets"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tickets/people": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Admitted managers and admins who can be assigned to tickets */
        get: operations["getTicketsPeople"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tickets/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ticket with its timeline */
        get: operations["getTicketsId"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Edit ticket fields (area reviewers, admin; assignees only the assignee set while todo/in_progress); changing area, assignees, size or est_pages starts a new review round */
        patch: operations["patchTicketsId"];
        trace?: never;
    };
    "/api/v1/tickets/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Move a ticket between columns; going back to todo/in_progress starts a new review round */
        post: operations["postTicketsIdStatus"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tickets/{id}/claim": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Join the assignees of a todo/in_progress ticket and set it in_progress */
        post: operations["postTicketsIdClaim"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tickets/{id}/comments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add a markdown comment */
        post: operations["postTicketsIdComments"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tickets/{id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Set own review vote in review/done; only binding votes make a ticket approved */
        put: operations["putTicketsIdReview"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List shared Redaktion documents, newest change first, with own unread flag (managers and admins) */
        get: operations["getDocuments"];
        put?: never;
        /** Create a shared document (managers and admins) */
        post: operations["postDocuments"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/documents/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a document and record the caller's view, which clears its unread flag */
        get: operations["getDocumentsId"];
        put?: never;
        post?: never;
        /** Delete a document (its creator or an admin; 409 stale version) */
        delete: operations["deleteDocumentsId"];
        options?: never;
        head?: never;
        /** Edit a document with optimistic concurrency (any manager or admin; 409 stale version) */
        patch: operations["patchDocumentsId"];
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Analytics: {
            /** @description Oldest day first, including days with no sign-ins. */
            daily: components["schemas"]["AnalyticsDay"][];
            people: components["schemas"]["AnalyticsPerson"][];
            /**
             * Format: date-time
             * @description Start of ongoing sign-in tracking. Older sign-ins may be available from surviving Better Auth sessions.
             */
            tracking_started_at: string;
        };
        AnalyticsDay: {
            /** Format: date */
            date: string;
            /** @description Distinct people signing in this day. */
            people: number;
            sign_ins: number;
        };
        AnalyticsParticipation: {
            /** @description Published polls, including hidden polls. */
            polls: components["schemas"]["AnalyticsPoll"][];
            /** @description One entry per person and poll with a current ballot. */
            votes: components["schemas"]["AnalyticsVote"][];
        };
        AnalyticsPerson: {
            /** Format: date-time */
            created_at: string;
            /**
             * Format: date-time
             * @description Earliest known successful sign-in, or null.
             */
            first_sign_in_at: null | string;
            /**
             * Format: date-time
             * @description Latest known successful sign-in, or null.
             */
            last_sign_in_at: null | string;
            name: string;
            /** @description Successful sign-ins in the selected window. */
            sign_in_count: number;
            /** @enum {string} */
            status: "commissioned" | "active" | "disabled";
            /** Format: uuid */
            user_id: string;
        };
        AnalyticsPoll: {
            hidden: boolean;
            /** Format: uuid */
            id: string;
            name: string;
            /** @enum {string} */
            status: "open" | "expired" | "closed";
        };
        AnalyticsSignIns: {
            has_more: boolean;
            /** @description Successful sign-ins, latest first. */
            timestamps: string[];
        };
        AnalyticsVote: {
            /**
             * Format: date-time
             * @description Latest timestamp across the person's current ballot entries for this poll.
             */
            last_voted_at: string;
            /** Format: uuid */
            poll_id: string;
            /** Format: uuid */
            user_id: string;
        };
        Area: {
            /** Format: uuid */
            id: string;
            name: string;
            position: number;
            reviewers: components["schemas"]["UserRef"][];
            version: number;
        };
        AreaEdit: {
            name: string;
            reviewer_ids: string[];
            version: number;
        };
        AreaInput: {
            name: string;
            reviewer_ids: string[];
        };
        Attachment: {
            caption: string;
            filename: string;
            id: string;
            mime_type: string;
            preview_url: string;
            size_bytes: number;
            url: string;
        };
        AttachmentEdit: {
            caption: string;
            version: number;
        };
        AttachmentUpload: {
            caption?: string;
            /** Format: binary */
            file: string;
            version: number;
        };
        AuditEvent: {
            action: string;
            actor_name: string;
            /** Format: date-time */
            created_at: string;
            entity_id: string;
            id: string;
        };
        BallotAudit: {
            /** @description Groups the complete selection from one ballot change. Null for legacy single-choice history. */
            ballot_id: null | string;
            /** Format: date-time */
            created_at: string;
            option_id: string;
            option_label: string;
            user_id: string;
            user_name: string;
        };
        BallotInput: {
            /**
             * Format: uuid
             * @description Client-generated key required for repeatable ballots; replay with the same selection returns success without an extra entry, changed selection conflicts.
             */
            ballot_id?: string;
            option_id?: string;
            option_ids?: string[];
            words?: string[];
        } & (unknown | unknown | unknown);
        BallotReceipt: {
            /**
             * Format: uuid
             * @description Client-generated key required for repeatable ballots; replay with the same selection returns success without an extra entry, changed selection conflicts.
             */
            ballot_id?: string;
            option_id: string;
            option_ids: string[];
            words?: string[];
        };
        Category: {
            /** @description Person polls only: every commissioned, active or disabled user, refreshed when opening and fixed thereafter. Existing polls retain explicit candidates. */
            all_people: boolean;
            /** @description Word portraits only: accept each ballot entry as a word or a phrase of up to 64 Unicode codepoints. Defaults to false. */
            allow_phrases: boolean;
            allow_self_vote: boolean;
            /** @description Number of distinct current voters. Editors only; null for students and contribution categories. */
            ballot_count: null | number;
            /**
             * Format: date-time
             * @description Automatic deadline, or null. Open polls become expired at this instant.
             */
            closes_at: null | string;
            /** Format: date-time */
            created_at: string;
            description: string;
            /** @description Person polls only: each vote is an unordered pair of exactly two different people (max_choices is 2) and results count pairs. Defaults to false. */
            duo: boolean;
            /** @description Non-pair person polls only: each ballot must contain exactly max_choices distinct eligible candidates. Otherwise max_choices is an upper limit. */
            exact_choices: boolean;
            /** @description Published poll is hidden from the Jahrgang and voting is suspended independently of status. */
            hidden: boolean;
            id: string;
            /** @enum {string} */
            kind: "idea" | "quote" | "memory" | "photo" | "steckbrief" | "person" | "proposal" | "words";
            /** @description Maximum selections for person/proposal polls or entries per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1. */
            max_choices: number;
            /** @description First current selection in canonical ID order (legacy compatibility), or null. */
            my_option_id: null | string;
            /** @description Viewer’s complete current selection; empty for contribution categories or before voting. */
            my_option_ids: string[];
            /** @description Only on Steckbrief collections with suggestions awaiting this viewer's personal decision, including after closing. */
            my_suggestion_decisions?: number;
            /** @description Only the viewer’s current original normalized words or phrases, empty for other kinds or before voting. Originals are unchanged by editorial moderation. */
            my_words?: string[];
            name: string;
            /** @description Only set for editors on contribution collections listed in the moderation centre. */
            needs_moderation?: boolean;
            /** @description True when there is no scheduled deadline. */
            ongoing: boolean;
            /**
             * Format: date-time
             * @description First publication, null before publication.
             */
            opened_at: null | string;
            /** @description Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ entries. */
            options: components["schemas"]["PollOption"][];
            /** @description Current voting participation among active users, regardless of role. Both counts use the same population and database snapshot. Editors only; null for students and contribution categories. Preserved ballots from people no longer eligible are excluded here but remain in ballot_count. */
            participation: components["schemas"]["VotingParticipation"] | null;
            /** @description Allow multiple contributions or independent ballot entries per person, independently of kind. False ballots retain one changeable current selection. */
            repeatable: boolean;
            /**
             * @description Effective status. Draft polls are only visible in Redaktion. The deadline makes open polls expired and open contribution collections effectively closed.
             * @enum {string}
             */
            status: "draft" | "open" | "expired" | "closed";
            /**
             * @description Steckbrief collections only: which hardcoded Steckbrief form this collection uses, fixed after creation. Empty for every other kind.
             * @enum {string}
             */
            template?: "" | "standard";
            version: number;
        };
        CategoryEdit: {
            /** @description Person polls: every commissioned, active or disabled user instead of explicit options. Defaults true on creation; omission preserves mode on edit. Other kinds require false. */
            all_people?: boolean;
            /** @description Word portraits only; allow entries with spaces and punctuation up to 64 Unicode codepoints. Omission preserves the mode on edit; switching away from words resets it. */
            allow_phrases?: boolean;
            allow_self_vote?: boolean;
            /**
             * Format: date-time
             * @description Future deadline or null to remove. A sparse poll edit can contain any of name, description and closes_at with version. Omission preserves the stored value. Extending or removing an expired deadline resumes voting while visible; closed polls require explicit reopening.
             */
            closes_at?: null | string;
            description?: string;
            /** @description Person polls only: each vote is an unordered pair of exactly two different people and max_choices is fixed at 2. Omission preserves the mode on edit; switching away from person resets it. */
            duo?: boolean;
            /** @description Non-pair person polls only: require exactly max_choices distinct eligible candidates per ballot. Omission preserves the mode on compatible drafts and resets it when switching to a pair or another kind. */
            exact_choices?: boolean;
            /** @enum {string} */
            kind?: "idea" | "quote" | "memory" | "photo" | "steckbrief" | "person" | "proposal" | "words";
            /** @description Maximum selections for person/proposal polls or entries per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1. */
            max_choices?: number;
            name?: string;
            /** @description True when there is no deadline. Contribution collection deadlines are fixed after creation. */
            ongoing?: boolean;
            /** @description Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ entries. */
            options?: components["schemas"]["CategoryOption"][];
            /** @description Allow multiple contributions per person independently of kind. Omission defaults from kind on create and preserves the stored flag on edit. */
            repeatable?: boolean;
            /**
             * @description Fixed after creation: omitted preserves the stored value, a different value is rejected.
             * @enum {string}
             */
            template?: "" | "standard";
            version: number;
        } & (unknown | (unknown | unknown | unknown));
        CategoryInput: {
            /** @description Person polls: every commissioned, active or disabled user instead of explicit options. Defaults true on creation; omission preserves mode on edit. Other kinds require false. */
            all_people?: boolean;
            /** @description Word portraits only; allow entries with spaces and punctuation up to 64 Unicode codepoints. Defaults false on creation and preserves the mode when omitted on edit. */
            allow_phrases?: boolean;
            allow_self_vote?: boolean;
            /**
             * Format: date-time
             * @description Future deadline, or null for a poll with no scheduled closing.
             */
            closes_at?: null | string;
            description: string;
            /** @description Person polls only: each vote is an unordered pair of exactly two different people and max_choices is fixed at 2. Defaults false on creation and preserves the mode when omitted on edit. */
            duo?: boolean;
            /** @description Non-pair person polls only: require exactly max_choices distinct eligible candidates per ballot. Omission defaults to false on creation. */
            exact_choices?: boolean;
            /** @enum {string} */
            kind: "idea" | "quote" | "memory" | "photo" | "steckbrief" | "person" | "proposal" | "words";
            /** @description Maximum selections for person/proposal polls or entries per voter for word portraits (1–500). Word portraits default to 3, other polls to 1; contribution kinds require 1. */
            max_choices?: number;
            name: string;
            /** @description True when there is no deadline. Omission defaults to true for contribution collections and follows closes_at for polls. */
            ongoing?: boolean;
            /** @description Empty for contribution kinds, word portraits, and all_people person poll input; otherwise explicit voting options. Word portrait responses never expose other voters’ entries. */
            options?: components["schemas"]["CategoryOption"][];
            /** @description Publish a ballot poll immediately in the same transaction. Omitted or false shares it as a Redaktion draft. */
            publish?: boolean;
            /** @description Allow multiple contributions per person independently of kind. Omission defaults from kind on create and preserves the stored flag on edit. */
            repeatable?: boolean;
            /**
             * @description Steckbrief collections only; defaults to standard on creation and is fixed afterwards. Other kinds require it empty or omitted.
             * @enum {string}
             */
            template?: "" | "standard";
        };
        CategoryOption: {
            label: string;
            user_id?: string;
        };
        CategoryStatusInput: {
            /**
             * Format: date-time
             * @description Optional replacement deadline when opening. Null removes it; omission preserves it.
             */
            closes_at?: null | string;
            /** @description Hide or show a published poll independently of its lifecycle, without changing its deadline. */
            hidden?: boolean;
            /**
             * @description Open or close a poll. Contribution collections also support the legacy draft transition.
             * @enum {string}
             */
            status?: "draft" | "open" | "closed";
            version: number;
        } & (unknown | unknown);
        CommentInput: {
            body: string;
        };
        Consent: {
            /** Format: date-time */
            accepted_at: null | string;
            draft: boolean;
            text: string[];
            version: string;
        };
        ConsentInput: {
            version: string;
        };
        Correction: {
            author_name: string;
            body: string;
            /** Format: date-time */
            created_at: string;
            id: string;
            resolved: boolean;
            submission_id: string;
        };
        Document: {
            /** @description Markdown. */
            body: string;
            /** Format: date-time */
            created_at: string;
            created_by: components["schemas"]["UserRef"];
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "meeting" | "note";
            title: string;
            /** @description Someone else changed the document after the caller last opened it (or the caller never opened it). */
            unread: boolean;
            /** @description The document was written by someone else and the caller has never opened or edited it. */
            unseen: boolean;
            /** Format: date-time */
            updated_at: string;
            updated_by: components["schemas"]["UserRef"];
            version: number;
        };
        DocumentEdit: {
            body: string;
            /** @enum {string} */
            kind: "meeting" | "note";
            title: string;
            version: number;
        };
        DocumentInput: {
            body: string;
            /** @enum {string} */
            kind: "meeting" | "note";
            title: string;
        };
        EmailHealth: {
            failed: number;
            /** Format: date-time */
            last_worker_run: null | string;
            pending: number;
        };
        EmailMessage: {
            attempts: number;
            /** Format: date-time */
            created_at: string;
            failure_code: null | string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "login" | "reminder";
            provider_message_id: null | string;
            recipient_email: string;
            recipient_masked: string;
            /** @enum {string} */
            status: "queued" | "accepted" | "delivered" | "deferred" | "bounced" | "failed" | "suppressed" | "cancelled" | "unknown";
            /** Format: uuid */
            user_id: null | string;
            user_name: null | string;
        };
        EmailMessageDetail: {
            events: components["schemas"]["EmailMessageEvent"][];
            message: components["schemas"]["EmailMessage"];
        };
        EmailMessageEvent: {
            /** Format: date-time */
            created_at: string;
            failure_code: null | string;
            /** Format: uuid */
            id: string;
            status: string;
        };
        EmailMessages: {
            items: components["schemas"]["EmailMessage"][];
            next_cursor: null | string;
        };
        EmailPolicy: {
            daily_limit: number;
            login_reserve: number;
            pause_all: boolean;
            paused: boolean;
            reminder_limit: number;
            version: number;
        };
        EmailProvider: {
            configured: boolean;
            credits: null | number;
            error: null | string;
            name: string;
            /** Format: date-time */
            observed_at: null | string;
        };
        EmailStatus: {
            health: components["schemas"]["EmailHealth"];
            policy: components["schemas"]["EmailPolicy"];
            provider: components["schemas"]["EmailProvider"];
            usage: components["schemas"]["EmailUsage"];
        };
        EmailUsage: {
            /** Format: date */
            day: string;
            login: number;
            remaining: number;
            reminder: number;
            reserved: number;
            used: number;
        };
        Error: {
            error: components["schemas"]["ErrorBody"];
        };
        ErrorBody: {
            code: string;
            message: string;
        };
        Me: {
            consent_required: boolean;
            contact_email: string;
            csrf_token: string;
            hide_duo?: boolean;
            hide_steckbrief?: boolean;
            hide_wordcloud?: boolean;
            project_management?: boolean;
            user: components["schemas"]["User"];
        };
        ModerationInput: {
            needs_moderation: boolean;
            version: number;
        };
        MyBallot: {
            /** @description Hidden poll entries are displayed without a collection link. */
            category_hidden: boolean;
            category_id: string;
            /** @enum {string} */
            category_kind: "person" | "proposal" | "words";
            category_name: string;
            /**
             * @description Effective poll status.
             * @enum {string}
             */
            category_status: "draft" | "open" | "expired" | "closed";
            /**
             * Format: date-time
             * @description Latest timestamp of this current ballot entry.
             */
            created_at: string;
            /** @description Ballot entry key, grouped across all selected options or words. */
            id: string;
        };
        PollOption: {
            id: string;
            label: string;
            user_id?: string;
        };
        PollResult: {
            count: number;
            label: string;
            option_id: string;
        };
        ReminderPreference: {
            enabled: boolean;
        };
        ReminderPreview: {
            eligible: number;
        };
        ReviewInput: {
            /** @description The ticket round the voter saw; a different current round returns 409 so stale votes never count in a new round. */
            round: number;
            self_confirmed?: boolean;
            /** @enum {string} */
            verdict: "approve" | "changes";
        };
        Revision: {
            actor_name: string;
            attachments: components["schemas"]["Attachment"][];
            body: string;
            context: string;
            /** Format: date-time */
            created_at: string;
            id: string;
            /** @enum {string} */
            status: "pending" | "accepted" | "rejected" | "withdrawn";
            /** @description The Stichwort at this revision; empty for revisions before Stichwörter existed. */
            tag?: string;
            title: string;
            version: number;
        };
        RosterEntry: {
            id: string;
            name: string;
        };
        StatusInput: {
            /** @enum {string} */
            status: "pending" | "accepted" | "rejected" | "withdrawn";
            version: number;
        };
        Submission: {
            attachments: components["schemas"]["Attachment"][];
            author_id: string;
            author_name: string;
            body: string;
            category_id: string;
            context: string;
            /** Format: date-time */
            created_at: string;
            id: string;
            /** @enum {string} */
            status: "pending" | "accepted" | "rejected" | "withdrawn";
            /** @description Optional Stichwort of a photo batch (photo collections only; empty otherwise or when none was given). Visible only to those who may read the submission. */
            tag?: string;
            title: string;
            /** Format: date-time */
            updated_at: string;
            version: number;
        };
        SubmissionEdit: {
            body: string;
            category_id: string;
            context: string;
            /** @description Optional Stichwort; photo collections only (400 elsewhere when not empty). Trimmed, at most 60 characters. Omitted keeps the stored one; empty clears it. */
            tag?: string;
            title: string;
            version: number;
        };
        SubmissionInput: {
            body: string;
            category_id: string;
            context: string;
            idempotency_key: string;
            /** @description Optional Stichwort; photo collections only (400 elsewhere when not empty). Trimmed, at most 60 characters. */
            tag?: string;
            title: string;
        };
        SubmissionUpload: {
            body?: string;
            caption?: string;
            category_id: string;
            context?: string;
            /** Format: binary */
            file: string;
            idempotency_key: string;
            /** @description Optional Stichwort; photo collections only (400 elsewhere when not empty). Trimmed, at most 60 characters. */
            tag?: string;
            /** @description Defaults to filename when omitted */
            title?: string;
        };
        Suggestion: {
            /** Format: uuid */
            author_id: string;
            author_name: string;
            body: string;
            /** Format: date-time */
            created_at: string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            question: "spitzname" | "drei_worte" | "erkennungszeichen" | "talent" | "spruch" | "pausenort" | "gruppenarbeit" | "superlativ" | "erinnerung" | "dank" | "in_zehn_jahren" | "vermissen" | "wunsch";
            /** @enum {string} */
            status: "pending" | "accepted" | "rejected" | "referred" | "approved" | "declined";
            /** Format: uuid */
            target_id: string;
            target_name: string;
            version: number;
        };
        SuggestionAnswer: {
            body: string;
            /** @enum {string} */
            question: "spitzname" | "drei_worte" | "erkennungszeichen" | "talent" | "spruch" | "pausenort" | "gruppenarbeit" | "superlativ" | "erinnerung" | "dank" | "in_zehn_jahren" | "vermissen" | "wunsch";
        };
        SuggestionDecision: {
            /**
             * @description Editors decide pending entries or reopen direct decisions. Only the subject may approve or decline a referral, which is final.
             * @enum {string}
             */
            status: "pending" | "accepted" | "rejected" | "referred" | "approved" | "declined";
            version: number;
        };
        SuggestionDirectory: {
            /** @description Only suggestions referred to this viewer for a personal decision. */
            decisions: components["schemas"]["Suggestion"][];
            /** @description Only suggestions written by the current viewer. */
            mine: components["schemas"]["Suggestion"][];
            people: components["schemas"]["SuggestionPerson"][];
        };
        SuggestionInput: {
            /** @description One nonempty answer per question. All answers are submitted atomically and reviewed separately. */
            answers: components["schemas"]["SuggestionAnswer"][];
            /** Format: uuid */
            idempotency_key: string;
            /** Format: uuid */
            target_id: string;
        };
        SuggestionPerson: {
            /** @description Names of contributors, once per person, without answers or moderation results. */
            contributors: string[];
            /** Format: uuid */
            id: string;
            /** @description Optional shared Leistungskurs from the personal Steckbrief. */
            lk: string;
            name: string;
            /** @description Pending suggestions for independent review. Editors only, excluding their own profile and suggestions they wrote. */
            pending?: null | number;
        };
        SystemStatus: {
            /** Format: date-time */
            backup_last_success: null | string;
            backup_stale: boolean;
            upload_bytes: number;
        };
        Ticket: {
            /** @description True when the current round has a binding approval by a still admitted editor. Derived, never client-written. */
            approved: boolean;
            /** Format: uuid */
            area_id: string;
            area_name: string;
            /** @description Everyone working on the ticket, sorted by name; empty when nobody is. */
            assignees: components["schemas"]["UserRef"][];
            body: string;
            comment_count: number;
            /** Format: date-time */
            created_at: string;
            created_by: components["schemas"]["UserRef"];
            est_pages: null | number;
            goal: string;
            /** Format: uuid */
            id: string;
            /** @description Newest timeline event of the ticket (who did what, when); null only when the ticket has no event. */
            last_event: components["schemas"]["TicketEvent"] | null;
            number: number;
            /** @description Votes of the current round. */
            reviews: components["schemas"]["TicketReview"][];
            round: number;
            /** @enum {string} */
            size: "XS" | "S" | "M" | "L" | "XL";
            /** @enum {string} */
            status: "todo" | "in_progress" | "review" | "done";
            /** Format: date-time */
            status_changed_at: string;
            title: string;
            /** @enum {string} */
            type: "aufgabe" | "artikel";
            /** Format: date-time */
            updated_at: string;
            version: number;
        };
        TicketDetail: {
            events: components["schemas"]["TicketEvent"][];
            ticket: components["schemas"]["Ticket"];
        };
        TicketEdit: {
            /** Format: uuid */
            area_id: string;
            assignee_ids: string[];
            body: string;
            est_pages: null | number;
            goal: string;
            /** @enum {string} */
            size: "XS" | "S" | "M" | "L" | "XL";
            title: string;
            version: number;
        };
        TicketEvent: {
            actor: components["schemas"]["UserRef"];
            body: string;
            /** Format: date-time */
            created_at: string;
            detail: string;
            /** Format: uuid */
            id: string;
            /** @enum {string} */
            kind: "comment" | "status" | "assign" | "review" | "edit";
        };
        TicketInput: {
            /** Format: uuid */
            area_id: string;
            assignee_ids: string[];
            body: string;
            est_pages: null | number;
            goal: string;
            /** @enum {string} */
            size: "XS" | "S" | "M" | "L" | "XL";
            title: string;
            /** @enum {string} */
            type: "aufgabe" | "artikel";
        };
        TicketReview: {
            binding: boolean;
            self_confirmed: boolean;
            /** Format: date-time */
            updated_at: string;
            user: components["schemas"]["UserRef"];
            /** @enum {string} */
            verdict: "approve" | "changes";
        };
        TicketStatusInput: {
            /** @enum {string} */
            status: "todo" | "in_progress" | "review" | "done";
            version: number;
        };
        User: {
            category_ids: string[];
            /** Format: date-time */
            created_at: string;
            id: string;
            name: string;
            /** @enum {string} */
            role: "student" | "manager" | "admin";
            /**
             * @description Lifecycle state: commissioned (provisioned, no access yet), active, disabled (login shows the appeal screen only), deleted (tombstone, never listed).
             * @enum {string}
             */
            status: "commissioned" | "active" | "disabled" | "deleted";
        };
        UserDeletionPreview: {
            /** @description The person's own current ballot rows. Other people's votes for them stay. */
            ballots: number;
            /** @description Stored upload files removed with those contributions: one original and one preview per attachment. */
            files: number;
            /** @description The person's own contributions, including their revisions, attachments and corrections. */
            submissions: number;
            /** @description Steckbrief suggestions written by or about this person. */
            suggestions: number;
        };
        UserEdit: {
            category_ids: string[];
            name: string;
            /** @enum {string} */
            role: "student" | "manager" | "admin";
            /**
             * @description Target lifecycle state. Allowed changes: commissioned to active (sends the invite), active to disabled, disabled to active; anything else is 409 invalid_transition.
             * @enum {string}
             */
            status: "commissioned" | "active" | "disabled";
        };
        UserRef: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        VersionInput: {
            version: number;
        };
        VotingParticipation: {
            /** @description All currently active users. */
            eligible: number;
            /** @description Currently eligible people with a current ballot in this collection. */
            voted: number;
        };
        /** @description Editorial anonymous original-entry tally and reversible moderation; contains no voter identity. Equal effective labels merge, counting each current voter once in results. */
        WordEntry: {
            count: number;
            excluded: boolean;
            /** @description Effective normalized word or phrase, depending on the category's allow_phrases setting. NFC lowercase, trimmed, 1–64 Unicode codepoints, and no control characters. */
            label: string;
            option_id: string;
            version: number;
            /** @description Original normalized word or phrase, depending on the category's allow_phrases setting. NFC lowercase, trimmed, 1–64 Unicode codepoints, and no control characters. */
            word: string;
        };
        WordModerationInput: {
            excluded: boolean;
            /** @description One Unicode NFC lowercase word or phrase, depending on allow_phrases; normalized on input, with no control characters. */
            label: string;
            version: number;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Me"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getMeConsent: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Consent"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postMeConsent: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConsentInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Consent"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getMeBallots: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MyBallot"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategories: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Category"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postCategories: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CategoryInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Category"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteCategoriesId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VersionInput"];
            };
        };
        responses: {
            /** @description No content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchCategoriesId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CategoryEdit"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Category"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    putCategoriesIdModeration: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ModerationInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Category"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategoriesIdSuggestions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SuggestionDirectory"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postCategoriesIdSuggestions: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SuggestionInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Suggestion"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategoriesIdSuggestionsReview: {
        parameters: {
            query: {
                target_id: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Suggestion"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchCategoriesIdSuggestionsSuggestionID: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
                suggestionID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SuggestionDecision"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Suggestion"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getSubmissions: {
        parameters: {
            query?: {
                category_id?: string;
                q?: string;
                status?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postSubmissions: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SubmissionInput"];
                "multipart/form-data": components["schemas"]["SubmissionUpload"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getSubmissionsId: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchSubmissionsId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SubmissionEdit"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postSubmissionsIdStatus: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StatusInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getSubmissionsIdRevisions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Revision"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getSubmissionsIdCorrections: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Correction"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postSubmissionsIdCorrections: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CommentInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Correction"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postSubmissionsIdCorrectionsCorrectionIDResolve: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
                correctionID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Correction"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postSubmissionsIdAttachments: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["AttachmentUpload"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteSubmissionsIdAttachmentsAttachmentID: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
                attachmentID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VersionInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchSubmissionsIdAttachmentsAttachmentID: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
                attachmentID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AttachmentEdit"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Submission"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAttachmentsId: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/octet-stream": string;
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAttachmentsIdPreview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": string;
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategoriesIdExport: {
        parameters: {
            query?: {
                status?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/zip": string;
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategoriesIdWords: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WordEntry"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchCategoriesIdWordsOptionID: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
                optionID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WordModerationInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WordEntry"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategoriesIdWordsExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/csv": string;
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postCategoriesIdStatus: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CategoryStatusInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Category"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    putCategoriesIdBallot: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BallotInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BallotReceipt"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategoriesIdResults: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PollResult"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getCategoriesIdAudit: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BallotAudit"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getRoster: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RosterEntry"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminAnalytics: {
        parameters: {
            query?: {
                days?: 7 | 30 | 90;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Analytics"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminAnalyticsSignIns: {
        parameters: {
            query: {
                days?: 7 | 30 | 90;
                page?: number;
                user_id: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalyticsSignIns"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminAnalyticsParticipation: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AnalyticsParticipation"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminUsers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["User"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteAdminUsersId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchAdminUsersId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UserEdit"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["User"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminUsersIdDeletion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserDeletionPreview"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminAudit: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuditEvent"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SystemStatus"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getMeEmailReminders: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReminderPreference"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchMeEmailReminders: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReminderPreference"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReminderPreference"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminEmailStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailStatus"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchAdminEmailSettings: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EmailPolicy"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailStatus"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminEmailMessages: {
        parameters: {
            query?: {
                cursor?: string;
                from?: string;
                kind?: "login" | "reminder";
                status?: string;
                to?: string;
                user_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailMessages"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAdminEmailMessagesId: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailMessageDetail"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postAdminEmailReconcile: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailStatus"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postAdminEmailRemindersPreview: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReminderPreview"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getAreas: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Area"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postAdminAreas: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AreaInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Area"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchAdminAreasId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AreaEdit"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Area"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getTickets: {
        parameters: {
            query?: {
                area?: string;
                assignee?: string;
                include_finished?: string;
                q?: string;
                type?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postTickets: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TicketInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getTicketsPeople: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserRef"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getTicketsId: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TicketDetail"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchTicketsId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TicketEdit"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postTicketsIdStatus: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TicketStatusInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postTicketsIdClaim: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postTicketsIdComments: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CommentInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TicketEvent"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    putTicketsIdReview: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReviewInput"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getDocuments: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Document"][];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    postDocuments: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DocumentInput"];
            };
        };
        responses: {
            /** @description Success */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Document"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getDocumentsId: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Document"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteDocumentsId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VersionInput"];
            };
        };
        responses: {
            /** @description No content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    patchDocumentsId: {
        parameters: {
            query?: never;
            header: {
                "X-CSRF-Token": string;
            };
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DocumentEdit"];
            };
        };
        responses: {
            /** @description Success */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Document"];
                };
            };
            /** @description Error */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
}
