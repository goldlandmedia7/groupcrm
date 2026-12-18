# Role guide: how much access to give each employee

Access is set in **Users & access**. Each person gets one **role** in each
company they work for, and optionally **exceptions** for one-off needs. The
database enforces every rule below; the screens only explain them.

## Who can manage access

| Who | Can do |
|---|---|
| Super Admin | Everything: add anyone, give any role (including Company Admin and Super Admin), change any admin. |
| Company Admin | Add staff to their own company and give them job roles. Cannot create, change, suspend or offboard another admin, and cannot give anything they do not have themselves. |
| Everyone else | Cannot manage access. They can ask for more from **Request access**. |

"Admin powers" means creating, editing, deleting or managing users or roles.
Anyone holding them must use two-step login (authenticator app).

## Recommended role per employee

| Employee | Role | Sees |
|---|---|---|
| Group owner / IT | Super Admin | All three companies |
| Company GM / director | Company Admin | Their company |
| Department head | Company Manager | Their department or company |
| Finance staff | Accounts | Company finance; CRM read-only |
| HR officer | HR | Staff records; no user management |
| Sales executive | Sales | Their own leads, deals and contacts |
| Sales team lead | Sales + a team-scope exception | Their team's records |
| Telecaller / lead generation | Lead Generation | Their own leads |
| Marketing | Marketing | Campaigns; leads read-only |
| Site engineer | Site Engineer | Assigned projects and tasks |
| Designer (Casavera) | Designer | Assigned projects |
| Approver | Approvals | Approval queues |
| Auditor / owner who only watches | Viewer | Read-only |

## Principles

1. **Start from the role.** Pick the closest role and check the summary shown
   under it ("This person will be able to ...").
2. **Least access.** Give the narrowest data scope that lets the person work:
   own records before team, team before department, department before company.
3. **Exceptions are temporary.** Use them for cover and one-off tasks, with a
   reason and an end date.
4. **Contractors and trainees get temporary access** with an end date; it
   stops automatically.
5. **Review every quarter** in the Reviews tab: keep, change or revoke.
6. **Leavers are offboarded**, not deleted: their records move to a colleague
   and their sessions end immediately.

## New employee checklist

1. Users & access → **Add user**: name, work email, company, role.
2. They receive a set-password email. If it does not arrive, use **Setup link**
   and send the link in a private chat (it works once and expires soon).
3. Open **View access** to confirm what they can do.
4. Admin roles: they set up two-step login at first sign-in.
