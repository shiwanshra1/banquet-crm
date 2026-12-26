import type { Permission } from '@atithi/shared';
import type { IconName } from '@/components';

/** First-time cards, one entry for every page of the app (a test checks that none is missing). `at` says which part of the screen the card points to. `need` hides a card from people it is not for. */
export interface TourStep { icon: IconName; title: string; body: string; at: 'top-left' | 'top-right' | 'middle' | 'bottom'; need?: Permission }

/** The home page of an Airbnb property is a different page at the same address. */
export const HOMES_FIRST: TourStep[] = [
  { icon: 'home-heart', title: 'All your homes', body: 'What needs doing comes first. The button on each card is the next step.', at: 'middle' },
  { icon: 'menu', title: 'Menu', body: 'Every page is here, with your profile and dark mode.', at: 'top-left' },
];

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
  '/homes/[id]': [{ icon: 'home-outline', title: 'One home', body: 'See if it is clean, who comes next and how the last guest left it.', at: 'middle' }, { icon: 'home-account', title: 'Give it to a caretaker', body: 'Tap Choose under Caretakers. They see only the homes you give them, and never your earnings.', at: 'bottom', need: 'org.manage' }],
  '/homes/clean/[id]': [{ icon: 'broom', title: 'Clean and tell', body: 'Tick each job and say how the guest left the home. The owner sees it at once.', at: 'middle' }],
  '/homes/vacancy': [{ icon: 'calendar-search', title: 'Which nights are free', body: 'Each row is a home. Empty squares are free nights. The last row counts the free homes.', at: 'middle' }],
  '/homes/book': [{ icon: 'calendar-plus', title: 'Book a guest', body: 'Choose dates and a home. The app does not let two guests take the same night.', at: 'middle' }],
  '/homes/stay/[id]': [{ icon: 'account-outline', title: 'Everything about this guest', body: 'Write their ID, add food and take money. Slide below when they come and when they leave.', at: 'middle' }],
  '/homes/edit': [{ icon: 'home-plus-outline', title: 'About the home', body: 'Set the price, Wi-Fi and key details. You can write your own list of cleaning jobs.', at: 'middle' }],
  '/homes/cost': [{ icon: 'cash-minus', title: 'Write what you spent', body: 'Soap, repairs, electricity. The owner sees it with the earnings of that home.', at: 'middle' }],
  '/homes/money': [{ icon: 'cash-multiple', title: 'Is the home earning?', body: 'What came in, what was spent and what is left, for each home and month.', at: 'middle' }],
  '/homes/calendar/[id]': [{ icon: 'calendar-sync', title: 'Join your Airbnb calendar', body: 'Paste the link from Airbnb once. New bookings then come in when you open the app.', at: 'middle' }],
  '/homes/settings': [{ icon: 'office-building-cog-outline', title: 'Your business', body: 'Your name, phone and UPI, used on bills and payments.', at: 'middle' }],
  '/help': [{ icon: 'lifebuoy', title: 'Ask us anything', body: 'Send a problem, a complaint or an idea. The answer shows on this page.', at: 'middle' }],
  '/admin': [{ icon: 'shield-crown-outline', title: 'All of AtithiFlow', body: 'How many properties and people use the app, and who needs your help.', at: 'middle' }],
  '/admin/properties': [{ icon: 'office-building-outline', title: 'Every property', body: 'The time on the right says when it was last used. Tap one to see its people.', at: 'middle' }],
  '/admin/property/[id]': [{ icon: 'account-group-outline', title: 'One property', body: 'Its people, their roles and when each one last opened the app.', at: 'middle' }],
  '/admin/logins': [{ icon: 'login-variant', title: 'Who uses the app', body: 'Latest first. Choose a role to see only those people.', at: 'middle' }],
  '/admin/help': [{ icon: 'message-reply-text-outline', title: 'Answer people here', body: 'Complaints come first. Your answer shows in their app.', at: 'middle' }],
  '/sign-in': [{ icon: 'google', title: 'One tap to sign in', body: 'Use the Google account your hotel knows you by. There is no password to remember.', at: 'middle' }],
  '/consent': [{ icon: 'shield-check-outline', title: 'Your data, your say', body: 'The top part is what the app needs to work. The two switches below are your choice, and you can change them any time.', at: 'middle' }],
  '/onboarding': [{ icon: 'hand-wave-outline', title: 'New hotel, or joining one?', body: 'Own the place? Set it up here. Working there? Ask for the property code and join.', at: 'middle' }],
  '/join': [{ icon: 'account-plus-outline', title: 'Join your hotel', body: 'Type the property code and pick your work. The owner says yes, then the app opens.', at: 'middle' }],
  '/menu': [{ icon: 'menu', title: 'Every page is here', body: 'You only see pages that are part of your work. Dark mode and Hindi are near the bottom.', at: 'middle' }],
  '/search': [{ icon: 'magnify', title: 'Find anything', body: 'Type a name, a room number or the last digits of a mobile number.', at: 'bottom' }],
  '/inbox': [{ icon: 'bell-outline', title: 'Waiting for you', body: 'Late work comes first. Tap a line to go straight to it.', at: 'middle' }],
  '/activity': [{ icon: 'timeline-text-outline', title: 'Who did what', body: 'Every change with the name and time, newest first.', at: 'middle' }],
  '/ai': [{ icon: 'robot-happy-outline', title: 'Ask about your business', body: 'Switch this on to ask Claude or ChatGPT about your sales. It can only read, never change anything.', at: 'middle' }],
  '/booking/new': [{ icon: 'calendar-plus', title: 'Hold or confirm a date', body: 'A hold keeps the date for a short time. Fill the form, check the total, then slide.', at: 'middle' }],
  '/booking/[id]': [{ icon: 'party-popper', title: 'One event, all in one place', body: 'Call the family, move the date, see the guests and take payments from here.', at: 'middle' }],
  '/booking/[id]/guests': [{ icon: 'account-group-outline', title: 'Guest list', body: 'Paste the family’s list to add everyone. On the day, open the door tab and tap each guest who arrives.', at: 'middle' }],
  '/booking/[id]/beo': [{ icon: 'clipboard-text-outline', title: 'For the kitchen', body: 'Plates, menu and raw material for this event. Share it with the staff on WhatsApp.', at: 'middle' }],
  '/cafe/order/[id]': [{ icon: 'silverware-fork-knife', title: 'Take the order', body: 'Tap dishes to add them, then send to the kitchen. Open the bill when the guest is done.', at: 'bottom' }],
  '/cafe/sales': [{ icon: 'cash-register', title: 'Sales for a day', body: 'Pick a day to see the total, how people paid and every bill.', at: 'middle' }],
  '/cafe/setup': [{ icon: 'silverware-variant', title: 'Dishes and tables', body: 'Add dishes with prices, and your tables. Switch a dish off when it is sold out.', at: 'middle' }],
  '/checkin': [{ icon: 'login-variant', title: 'Start your day', body: 'Scan the code on the entrance phone, or type its 6 digits. Do the same when you leave.', at: 'middle' }],
  '/customer/[phone]': [{ icon: 'history', title: 'Know your guest', body: 'Past events, stays, cafe visits and calls from this mobile number.', at: 'middle' }],
  '/enquiries/stats': [{ icon: 'chart-donut', title: 'What calls turn into', body: 'See where people come from, how many book and why others do not.', at: 'middle' }],
  '/folio/[id]': [{ icon: 'receipt-text-outline', title: 'The room bill', body: 'Everything the guest owes is here. Take the payment first, then slide to check out.', at: 'bottom' }],
  '/group': [{ icon: 'domain', title: 'All your properties', body: 'Compare today and this month. Tap one to switch to it.', at: 'middle' }],
  '/hr/kiosk': [{ icon: 'qrcode', title: 'Entrance phone', body: 'Keep this open at the entrance. The code changes by itself, so an old photo of it will not work.', at: 'middle' }],
  '/hr/payroll': [{ icon: 'cash-multiple', title: 'Salaries', body: 'Worked out from attendance, with advances already taken off. Share it for Excel at the bottom.', at: 'middle' }],
  '/hr/shifts': [{ icon: 'calendar-clock', title: 'Who works when', body: 'Plan the week here. Each person sees their own shift on Home.', at: 'middle' }],
  '/hr/staff': [{ icon: 'account-multiple-outline', title: 'Your people', body: 'Add everyone who works here and link their login. Print QR cards for quick check-in.', at: 'middle' }],
  '/lead/[id]': [{ icon: 'account-search-outline', title: 'Turn a call into a booking', body: 'Call or message from here, move the stage along, then hold the date.', at: 'middle' }],
  '/lead/new': [{ icon: 'content-paste', title: 'Paste and it fills', body: 'Paste the WhatsApp message at the top. Name, date and guests fill in; check them and save.', at: 'middle' }],
  '/privacy': [{ icon: 'shield-account-outline', title: 'You are in control', body: 'Get a copy of your data, change your choices or delete your account here.', at: 'middle' }],
  '/settings': [{ icon: 'cog-outline', title: 'Your hotel’s details', body: 'The name, GST and UPI ID here are printed on bills. Halls and their rates are below.', at: 'middle' }],
  '/stock/[id]': [{ icon: 'package-variant', title: 'One item', body: 'What is left, how long it will last and every time it moved.', at: 'middle' }],
  '/stock/count': [{ icon: 'counter', title: 'Count the shelf', body: 'Type what you really see. Leave the rest blank, and the app fixes the difference.', at: 'middle' }],
  '/stock/move': [{ icon: 'swap-horizontal', title: 'Stock in and out', body: 'Pick what happened at the top, tap the items, type how much and save.', at: 'middle' }],
  '/stock/movers': [{ icon: 'chart-bar', title: 'Fast and slow items', body: 'Use the ones expiring soon first. Items sitting idle are money stuck on the shelf.', at: 'middle' }],
  '/stock/new': [{ icon: 'plus-box-outline', title: 'Add an item', body: 'Give the name, unit and what you have now. Set a low mark and the app warns you in time.', at: 'middle' }],
  '/stock/variance/[bookingId]': [{ icon: 'scale-balance', title: 'Used vs plan', body: 'Compares what the kitchen took with what the menu needed for this event.', at: 'middle' }],
};

/** The page a person is on, whichever booking or room it shows: ['booking', '[id]', 'beo'] is '/booking/[id]/beo'. */
export const pageOf = (segments: readonly string[]) => `/${segments.filter((s) => !s.startsWith('(') && s !== 'index').join('/')}`;
