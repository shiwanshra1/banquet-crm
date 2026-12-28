import type { IconName } from './Icon';

/** One drawn icon per choice, all from the same outline family, so every option is a picture tile (never a radio button). */
const MAP: Record<string, IconName> = {
  // Slots
  morning: 'weather-sunny', evening: 'weather-night', full_day: 'hours-24',
  // Events
  wedding: 'ring', reception: 'glass-cocktail', engagement: 'diamond-stone', birthday: 'cake-variant-outline', corporate: 'briefcase-outline', kitty_party: 'tea-outline', religious: 'candle', other: 'dots-horizontal',
  // Lead stages
  new: 'star-outline', contacted: 'phone-check-outline', site_visit: 'map-marker-outline', tasting: 'silverware-variant', hold: 'calendar-clock-outline', won: 'trophy-outline', lost: 'close-circle-outline',
  // Lead sources and enquiry channels
  walk_in: 'walk', phone: 'phone-outline', whatsapp: 'whatsapp', instagram: 'instagram', website: 'web', wedmegood: 'heart-outline', justdial: 'magnify', referral: 'account-multiple-outline',
  call_in: 'phone-incoming-outline', call_out: 'phone-outgoing-outline', google: 'google', ota: 'earth', email: 'email-outline',
  // Purposes and outcomes
  room: 'bed-outline', party: 'party-popper', corporate_event: 'briefcase-outline', restaurant: 'silverware-fork-knife', cafe: 'coffee-outline', room_service: 'room-service-outline', complaint: 'emoticon-sad-outline', job: 'account-tie-outline', vendor: 'truck-outline',
  booked: 'check-decagram-outline', follow_up: 'phone-return-outline', price_check: 'tag-outline', unavailable: 'calendar-remove-outline', too_expensive: 'cash-remove', wrong_number: 'phone-remove-outline', info_given: 'information-outline',
  // Money
  upi: 'qrcode', cash: 'cash', card: 'credit-card-outline', bank: 'bank-outline', bank_transfer: 'bank-outline', cheque: 'checkbook', neft: 'bank-outline',
  // Food
  veg: 'leaf', non_veg: 'food-drumstick-outline', jain: 'sprout-outline', vegan: 'carrot', egg: 'egg-outline',
  // Roles
  owner: 'crown-outline', manager: 'account-star-outline', gm: 'account-star-outline', sales: 'account-voice', accountant: 'calculator-variant-outline', front_desk: 'bell-outline', housekeeping: 'broom', kitchen: 'chef-hat', chef: 'chef-hat', store: 'warehouse', store_keeper: 'warehouse', captain: 'room-service-outline', waiter: 'silverware', service: 'room-service-outline', maintenance: 'wrench-outline', security: 'shield-account-outline', staff: 'account-outline', hr: 'account-group-outline', banquet: 'party-popper', accounts: 'calculator-variant-outline', management: 'account-tie-outline',
  // Outlets and halls
  rooms: 'bed-outline', bar: 'glass-cocktail', spa: 'spa-outline', laundry: 'washing-machine', main: 'warehouse',
  hall: 'domain', lawn: 'grass', rooftop: 'home-roof', conference: 'presentation', poolside: 'pool', terrace: 'home-roof',
  hotel: 'office-building-outline', banquet_hall: 'party-popper', marriage_hall: 'ring', mixed: 'home-city-outline',
  // Pay and leave
  monthly: 'calendar-month-outline', daily: 'calendar-today', hourly: 'clock-outline', casual: 'beach', sick: 'medical-bag', unpaid: 'cash-remove',
  // Tickets
  incident: 'alert-octagon-outline', lost_found: 'bag-personal-outline', low: 'coffee-outline', normal: 'clock-outline', urgent: 'fire',
  // Stock categories, units, reasons
  grain: 'barley', grains: 'barley', vegetables: 'carrot', dairy: 'cheese', meat: 'food-drumstick-outline', spices: 'shaker-outline', oil: 'bottle-tonic-outline', beverages: 'cup-outline', beverage: 'cup-outline', dry: 'sack', grocery: 'basket-outline', groceries: 'basket-outline', fruits: 'food-apple-outline', cleaning: 'spray-bottle', disposables: 'cup-outline', decor: 'flower-outline', linen: 'hanger', fuel: 'gas-cylinder',
  kg: 'weight-kilogram', g: 'weight-gram', l: 'cup-water', ml: 'eyedropper', pcs: 'numeric', packet: 'package-variant-closed', bottle: 'bottle-soda-outline', box: 'package-variant', dozen: 'egg-outline',
  spoiled: 'food-off-outline', expired: 'calendar-alert', broken: 'glass-fragile', overcooked: 'pot-steam-outline', returned: 'keyboard-return', leftover: 'food-takeout-box-outline', spillage: 'water-outline',
  // Expenses
  repairs: 'wrench-outline', transport: 'truck-outline', stationery: 'pencil-outline', utilities: 'lightning-bolt-outline', staff_welfare: 'hand-heart-outline', marketing: 'bullhorn-outline',
  // Folio
  discount: 'sale', food: 'silverware-fork-knife', minibar: 'fridge-outline', extra_bed: 'bed-outline', late_checkout: 'clock-alert-outline', early_checkin: 'clock-fast', damage: 'glass-fragile', transfer: 'taxi', misc: 'dots-horizontal',
  ep: 'bed-outline', cp: 'coffee-outline', map: 'food-outline', ap: 'food-variant',
  aadhaar: 'card-account-details-outline', passport: 'passport', driving_licence: 'card-account-details-star-outline', voter_id: 'vote-outline', pan: 'card-text-outline',
  // Airbnb homes
  airbnb: 'home-heart', booking: 'web', booking_com: 'web', direct: 'phone-outline', caretaker: 'home-account', good: 'emoticon-happy-outline', small_damage: 'alert-outline', big_damage: 'alert-octagon-outline',
  whole: 'home-outline', by_room: 'bed-outline', supplies: 'spray-bottle', repair: 'wrench-outline', electricity: 'lightning-bolt-outline', internet: 'wifi', rent: 'key-outline', salary: 'account-cash-outline', site_fee: 'percent-outline',
  // Messages to AtithiFlow
  help: 'lifebuoy', idea: 'lightbulb-on-outline',
  // Gate
  visitor: 'account-arrow-right-outline', material_in: 'truck-delivery-outline', material_out: 'truck-fast-outline', delivery: 'truck-delivery-outline', vehicle: 'car-outline', contractor: 'account-hard-hat-outline', key: 'key-variant', parcel: 'package-variant-closed',
};

export const optionIcon = (value: string): IconName | undefined => MAP[value.toLowerCase()];
