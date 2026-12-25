import type { Permission } from '@atithi/shared';
import type { IconName } from '@/components';

/** First-time cards. `at` says which part of the screen the card points to. `need` hides a card from people it is not for. */
export interface TourStep { icon: IconName; title: string; body: string; at: 'top-left' | 'top-right' | 'middle' | 'bottom'; need?: Permission }

export const TOURS: Record<string, TourStep[]> = {
  '/': [
    { icon: 'office-building-outline', title: 'This is your hotel', body: 'Windows light up as rooms fill. The lawn lights up on event days.', at: 'middle' },
    { icon: 'menu', title: 'Menu', body: 'Every page is here, with your profile and dark mode.', at: 'top-left' },
    { icon: 'bell-outline', title: 'What needs you', body: 'A red dot means something new is waiting. The magnifier next to it finds any guest, item or page.', at: 'top-right' },
    { icon: 'plus', title: 'Add something new', body: 'The round button holds the three things you add most.', at: 'bottom' },
  ],
  '/leads': [
    { icon: 'account-search-outline', title: 'People asking for a date', body: 'Hot leads come first. Tap one to call, message or book.', at: 'middle' },
    { icon: 'content-paste', title: 'Paste a WhatsApp message', body: 'When adding a lead, paste the message and the form fills itself.', at: 'bottom' },
  ],
  '/calendar': [
    { icon: 'calendar-month-outline', title: 'Every date', body: 'The left mark is morning, the right mark is evening. Amber is a hold.', at: 'middle' },
    { icon: 'calendar-plus', title: 'Free date?', body: 'Tap a day to see its events, then book it from there.', at: 'bottom', need: 'crm.manage' },
  ],
  '/stock': [
    { icon: 'cart-outline', title: 'What to buy', body: 'The list already counts plates for the events coming up.', at: 'middle' },
    { icon: 'swap-horizontal', title: 'Stock in and out', body: 'Record what arrives and what the kitchen takes. Counts stay right by themselves.', at: 'bottom', need: 'inventory.manage' },
  ],
  '/command': [
    { icon: 'view-dashboard-outline', title: 'The whole property', body: 'Money first, then rooms, outlets and people. Tap anything to open it.', at: 'middle' },
  ],
  '/rooms': [
    { icon: 'bed-outline', title: '14 nights at a glance', body: 'Tap a free square to reserve. Tap a filled one to check in, extend or move.', at: 'middle' },
    { icon: 'receipt-text-outline', title: 'Guest bill', body: 'Cafe bills, laundry and payments all sit on one bill until check-out.', at: 'bottom' },
  ],
  '/housekeeping': [
    { icon: 'broom', title: 'Rooms to clean', body: 'Rooms with guests leaving come first. Tap a room when you start and when you finish.', at: 'middle' },
  ],
  '/cafe': [
    { icon: 'coffee-outline', title: 'Your tables', body: 'Tap a free table to start an order. A filled table shows the running bill.', at: 'middle' },
  ],
  '/cafe/kitchen': [
    { icon: 'chef-hat', title: 'Dishes to cook', body: 'Oldest first. Tap a dish when it is ready to go out.', at: 'middle' },
  ],
  '/enquiries': [
    { icon: 'phone-in-talk-outline', title: 'Write every call down', body: 'Three taps: how they reached you, what they wanted, what happened. Follow-ups remind you by themselves.', at: 'middle' },
  ],
  '/approvals': [
    { icon: 'check-decagram-outline', title: 'You decide', body: 'Discounts, cash, leave and new people wait here until you say yes or no.', at: 'middle' },
  ],
  '/hr': [
    { icon: 'account-hard-hat-outline', title: 'Attendance', body: 'Show the attendance code on your phone. Staff type it on theirs to check in.', at: 'middle' },
    { icon: 'pencil-outline', title: 'Forgot to check in?', body: 'Tap a name to mark the day by hand, with the time.', at: 'bottom' },
  ],
  '/board': [{ icon: 'account-group-outline', title: 'Who is in today', body: 'By department, with leave and shifts. Tap a person for their month.', at: 'middle' }],
  '/tasks': [{ icon: 'checkbox-marked-outline', title: 'To-do list', body: 'Tap the circle when a task is done. You can undo it.', at: 'middle' }],
  '/tickets': [{ icon: 'wrench-outline', title: 'Something broken?', body: 'Report it here. An urgent one goes to the top of everyone’s list.', at: 'middle' }],
  '/logs': [{ icon: 'notebook-outline', title: 'Registers', body: 'Handover notes, petty cash, the gate and leave, all in one place.', at: 'middle' }],
  '/night-audit': [{ icon: 'weather-night', title: 'Close the day', body: 'Count the cash drawer. The app tells you what it should be.', at: 'middle' }],
  '/insights': [{ icon: 'chart-timeline-variant', title: 'What is coming', body: 'Expected rooms for 14 nights, a suggested rate, GST and your budget.', at: 'middle' }],
  '/reports': [{ icon: 'chart-box-outline', title: 'Month by month', body: 'Sales, how full you were, and where leads come from.', at: 'middle' }],
  '/team': [{ icon: 'account-key-outline', title: 'Who can open what', body: 'Share the property code. New people wait for your yes, and you choose their role.', at: 'middle' }],
  '/setup': [{ icon: 'office-building-cog-outline', title: 'Set up once', body: 'Outlets, room types and floors. You can stop and come back any time.', at: 'middle' }],
  '/stock/places': [{ icon: 'warehouse', title: 'Each store on its own', body: 'Send stock from the main store to the cafe or bar and both counts change.', at: 'middle' }],
  '/stock/pos': [{ icon: 'cart-outline', title: 'Order from suppliers', body: 'Send the order on WhatsApp. When it arrives, tap received and stock goes up.', at: 'middle' }],
  '/stock/packages': [{ icon: 'book-open-variant', title: 'What goes in a plate', body: 'With recipes in place, the app knows how much to buy for each event.', at: 'middle' }],
  '/io': [{ icon: 'file-excel-outline', title: 'Bring your Excel', body: 'Copy rows from Excel and paste them here. You see every mistake before anything is saved.', at: 'middle' }],
  '/feedback': [{ icon: 'star-outline', title: 'Hear from guests', body: 'Print the QR. Happy guests are asked for a Google review, unhappy ones reach you first.', at: 'middle' }],
};
