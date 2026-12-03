/**
 * Mock reviewer/demo tickets for Apple Store Review and offline development.
 *
 * Only imported dynamically inside `if (IS_MOCK)` blocks so that
 * production builds contain zero demo ticket code.
 */

import type { Ticket } from '@/types';

export const REVIEWER_DEMO_TICKETS: Ticket[] = [
  {
    id: 'tkt_reviewer_01',
    attendee_email: 'reviewer@tedx-review.test',
    attendee_name: 'App Store Reviewer',
    ticket_type: 'VIP Access',
    qr_payload: 'EVENTORA:TEDX2026:TKT-9001-VIP-REVIEWER-VERIFIED',
    status: 'valid',
    seat_info: 'Row B, Seat 14',
    created_at: new Date().toISOString(),
  },
  {
    id: 'tkt_reviewer_02',
    attendee_email: 'reviewer@tedx-review.test',
    attendee_name: 'App Store Reviewer Guest',
    ticket_type: 'General Admission',
    qr_payload: 'EVENTORA:TEDX2026:TKT-9001-GA-GUEST-VERIFIED',
    status: 'valid',
    seat_info: 'Row B, Seat 15',
    created_at: new Date().toISOString(),
  },
];

// Reviewer OTP - only valid when paired with reviewer@tedx-review.test or demo@tedx.test
export const REVIEWER_OTP = '123456';
