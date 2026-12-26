# Edge cases the app handles

Where the app **warns**, the person can still go on. Where it **stops**, going on could never be right.

## Attendance and staff
1. Night shift: a check-out after midnight closes yesterday's shift instead of starting a new day.
2. Double tap or double scan: a second one within 5 minutes does nothing.
3. HR marked someone absent or on leave and they turn up: checking in makes them present.
4. People on leave or absent are not counted as "in" on the staff board.
5. Forgot to check out: HR can put in the times, also for past days; the salary page shows how many days are missing one.
6. Nobody can be marked present for a future date.
7. Approved leave reaches the register and the salary; unpaid leave is unpaid.
8. Overlapping leave stops; people can cancel their own waiting request.
9. Two check-ins at the same moment do not crash or count twice.
10. Staff who left are not in the salary list.
11. One app login cannot be linked to two staff.
12. Giving a shift that clashes, or to someone on leave, warns.
13. A task cannot be given to someone from another property; people see tasks they made.
14. *New:* staff without a phone have a QR card; the entrance phone scans it.
15. *New:* lost or copied card: make a new code, the old one stops at once.
16. *New:* a card from another property, or any other QR code, is refused with a reason.
17. *New:* staff with a phone can scan the entrance code instead of typing it, and show their own QR.
18. *New:* morning and evening shift on one day: they check in again, and the gap is a break that is not paid.
19. *New:* late is counted after 10 minutes' grace, from the shift; extra hours are shown too. Neither changes pay by itself.
20. *New:* someone leaves: their future shifts go, open tasks are free again, their card stops, and HR is told if their login still works.
21. *New:* salary slip to send, with the advance taken back.

## Logins and roles
22. Wrong PIN five times locks it for a while.
23. Two managers approving the same request: only the first counts.
24. A join request cannot change the role of someone already on the team.
25. An invite code cannot be used twice at the same moment.
26. Changing a role clears the old special permissions.
27. Someone removed while the app is open loses access right away.
28. A login that ran out renews itself; no internet and slow internet say so.
29. A deleted account leaves no name or email behind in join requests.
30. Each role sees only its own work; money is hidden from people without that permission.

## Rooms and guests
31. Check-in before the date, or while the last guest is still in, asks first; a room not yet cleaned warns.
32. A guest who stays past the date stays visible and marked, instead of vanishing.
33. Extend, shorten or move room, with clashes checked.
34. Check-out on the arrival day still bills one night.
35. Check-out with money due warns; tapping twice makes one invoice.
36. A room with a guest or bookings cannot be switched off.
37. *New:* a returning guest is recognised by mobile number: visits, last room, money left owing. Their ID is filled in only when name and number both match.
38. *New:* walk-in: reserve and check in with one button, then the bill page asks for the ID.
39. *New:* check-in without an ID warns.
40. *New:* check-out more than an hour late with no late charge warns.
41. *New:* every guest has a story: reserved, checked in, each charge and payment, checked out, when and by whom.
42. *New:* the guest bill can be printed or saved as a PDF.

## Cafe and kitchen
43. Paying twice, or on two phones: one bill, stock taken once.
44. A bill changed on another phone meanwhile: the waiter is told the new total.
45. A table with an open bill cannot be removed.
46. A waiter works only in their own outlets.
47. Cancelling after the kitchen started needs an approver and a reason.
48. *New:* a bill paid part cash, part UPI or card must add up; only the cash part is expected in the drawer.
49. *New:* a bill split between friends shows how much each pays.
50. *New:* the kitchen can mark a dish sold out.

## Banquets and enquiries
51. More guests than the hall holds warns.
52. Changing guests or plate rate updates what is still to be paid.
53. Moving a booking to another date checks that hall and slot.
54. Cancelled booking: refund recorded, and the lead is no longer "won".
55. A hold can be extended; a confirmed booking cannot slip back to a hold.
56. A payment cannot be dated in the future or put on another booking.
57. The same mobile number on two leads warns.
58. An enquiry can be linked only to a guest or booking of the same property.
59. *New:* more guests came than booked: the extra plates can be billed when the event is closed.

## Stock and suppliers
60. A count in the main store no longer changes the outlets' stock.
61. An order received twice by mistake adds stock once.
62. The same item twice in an order or recipe no longer crashes.
63. The unit cannot be changed once the item has moved.
64. An order with no price does not wipe the item's cost.
65. *New:* supplier bills can be marked paid (once), the total owed is shown, and cash paid leaves the drawer.

## Money, reports and files
66. Day close counts GST on cafe bills, leaves out UPI petty cash, and does not count bills put on a room as cash.
67. The day cannot be closed twice or for a future date.
68. Dates on invoices and GST sheets follow Indian time.
69. The salary sheet in Excel uses the same maths as the salary page.
70. A cell starting with `=` cannot run as a formula in Excel.
71. *New:* pick a CSV file from the phone. Commas, semicolons, tabs and Indian dates (01/04/2025) are read; an Excel file is recognised and explained.
72. *New:* a file with a few bad rows: the good ones can be added, the bad ones are listed with the reason.
73. *New:* adding the same file twice does not double the list.
74. *New:* mobile numbers that themselves start with 91 are no longer cut.
75. *New:* leads can be imported too.

## Found while testing on the phone screen (26 Dec 2026)
76. Long pages with pull-to-refresh scroll to the end.
77. Back while typing only hides the keyboard; the form stays open and keeps the text.
78. The entrance and kitchen screens do not switch themselves off.
79. A staff card held in front of the camera counts once.
80. The import result and its Add button show above the paste box, not hidden below it.
81. A takeaway or room-service order paid first stays on the kitchen screen until served, for up to 3 hours.
82. A double tap on a room booking sends it once.
83. Guests who left are grey in the room grid and not counted as staying tonight.
84. Counts of one read correctly ("1 row", not "1 rows").
85. About 90 missing Hindi phrases added, with months and am/pm times.
86. The clock and battery icons are visible on the sign-in screen in light mode.

## Found by walking one full day through all 13 roles (26 Dec 2026)
87. When the manager answers a discount request, the person who asked sees it on Home, on the order and on the bill, and an approved discount fills itself in.
88. The clock and battery icons are visible on Leads, Calendar and Stock in light mode.
89. While halls, guests or stock items are still loading, the page shows its loading shapes instead of saying there are none.
90. Leave requests show readable dates to the manager.
91. A new page cannot be added without its first-time tutorial in English and Hindi: a test checks every page.
92. The four small tiles on a booking or a lead fit "WhatsApp" on one line.
93. An item's history says "Moved", "Cafe order" or "Purchase order" in words, never an internal code.
94. A salary advance says "Waiting" and "Jan 2027", not "pending" and "2027-01".
95. Close the day lists cash paid to suppliers, so the expected cash can be added up by hand.

## Airbnb homes and super admin
96. Two guests cannot take the same night in one home, whether typed in or read from a booking site's calendar. A clash is shown to the owner and nothing is overwritten.
97. A caretaker opens only the homes given to them, and sees what to collect but never the earnings.
98. When the site has collected the money, nobody asks the guest again, also if the guest leaves early. Food is still collected.
99. A home closed for repair stays closed until the repair is marked as done.
100. Marking a home ready with jobs not ticked gives a warning, not a block.
101. A calendar link is accepted only from known booking sites, also after a redirect.
102. A removed home keeps its old guests, bills and earnings.
103. An Airbnb owner is not told to close the day, and search opens the guest's Airbnb page.
104. The address and Wi-Fi password are not offered for sending after the guest has left.
105. Only confirmed emails on the server's private list open the super admin pages. Everyone else gets "not found".
106. The super admin never sees guests, bills or amounts of a property.
107. One person can send 10 help messages a day.

## Not built
PF/ESI, one booking for several rooms, OTA channel manager, payments collected by the app itself.
