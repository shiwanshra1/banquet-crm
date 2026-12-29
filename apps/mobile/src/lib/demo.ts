import type { IconName } from '@/components/Icon';
import { API_BASE } from './api';

/** The separate "AtithiFlow Demo" app (APP_VARIANT=demo): no Google sign-in, made-up data, its own server. */
export const isDemo = process.env.EXPO_PUBLIC_DEMO === '1';

export interface DemoJob { login: string; name: string; job: string; sees: string; icon: IconName }
/** The people in the made-up data (scripts/demo/seed.mjs). */
export const DEMO_PLACES: { place: string; about: string; jobs: DemoJob[] }[] = [
  { place: 'Shagun Palace', about: 'Hotel, banquet halls, restaurant and cafe', jobs: [
    { login: 'owner', name: 'Aarav', job: 'Owner', sees: 'Everything: money, rooms, events, staff', icon: 'crown-outline' },
    { login: 'manager', name: 'Kiran', job: 'Manager', sees: 'Runs the day and says yes or no', icon: 'account-star-outline' },
    { login: 'sales', name: 'Isha', job: 'Sales', sees: 'New customers, calendar, event bookings', icon: 'account-voice' },
    { login: 'frontdesk', name: 'Geeta', job: 'Front desk', sees: 'Rooms, check in, check out, bills', icon: 'bell-outline' },
    { login: 'captain', name: 'Sunil', job: 'Captain', sees: 'Tables, orders and restaurant bills', icon: 'room-service-outline' },
    { login: 'waiter', name: 'Imran', job: 'Waiter', sees: 'Takes orders and sends them to the kitchen', icon: 'silverware' },
    { login: 'kitchen', name: 'Raju', job: 'Kitchen', sees: 'Dishes to cook, menu and prices', icon: 'chef-hat' },
    { login: 'store', name: 'Mohan', job: 'Store', sees: 'Stock, suppliers and orders to them', icon: 'warehouse' },
    { login: 'housekeeping', name: 'Kamla', job: 'Housekeeping', sees: 'Rooms to clean', icon: 'broom' },
    { login: 'maintenance', name: 'Vikas', job: 'Maintenance', sees: 'Repairs to do', icon: 'wrench-outline' },
    { login: 'hr', name: 'Pooja', job: 'HR', sees: 'Attendance, shifts, leave and salary', icon: 'account-group-outline' },
    { login: 'accounts', name: 'Nitin', job: 'Accounts', sees: 'Payments, expenses, GST, day close', icon: 'calculator-variant-outline' },
    { login: 'staff', name: 'Deepak', job: 'Staff', sees: 'Own tasks, shifts and leave', icon: 'account-outline' },
  ] },
  { place: 'Lake Homes', about: 'Three Airbnb homes', jobs: [
    { login: 'nina', name: 'Naina', job: 'Airbnb owner', sees: 'Homes, guests, cleaning and money', icon: 'home-city-outline' },
    { login: 'ravi', name: 'Ravi', job: 'Caretaker', sees: 'Guests coming, cleaning and repairs', icon: 'key-outline' },
  ] },
];

/** Puts the made-up data back as it was. */
export async function startAgain(): Promise<boolean> {
  try {
    return (await fetch(`${API_BASE}/demo/reset`, { method: 'POST' })).ok;
  } catch {
    return false;
  }
}
