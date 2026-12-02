# Bulk Import of Source Connections

When you create a source group, you can register all of its servers **from a single file** instead of typing them in one at a time. This is the practical way to add dozens of servers.

**Use CSV or Excel, whichever you prefer.** The content is identical and both produce the same result.

---

## 1. Quick start

1. On **Source Services**, press **Add**. In **Add Source Service**, choose **Source Type: On-premise (SSH)**, enter the service name and turn on **With Source Connection**.
2. Click **Download Source Connection Template** to get the file layout.
3. Fill in your server details. You may open the template in Excel and save it back as **either CSV or .xlsx**.
4. Click **Import Source Connection** and pick your file.
5. **The rows to be registered are shown on screen.** Review them.
6. If everything looks right, press **Add**.

> Choosing a file does not register anything on its own. **There is always a review step.**
>
> If you already entered connections with **Go add Source Connection**, picking a file asks first whether to replace them with the file. **Keep my connections** leaves them as they are.

---

## 2. Columns

| Column | Required | Description |
|--------|:--------:|-------------|
| `name` | **Yes** | Connection name |
| `description` | No | Free-text description |
| `ip_address` | **Yes** | Server IP address (for example `10.0.0.11`) |
| `ssh_port` | No | SSH port. Defaults to `22` when left empty |
| `user` | **Yes** | Login account (for example `ubuntu`) |
| `password` | Conditional | Password |
| `private_key` | Conditional | Full contents of the private key file |

### Filling in the credentials

**`user` is always required**, together with **at least one of `password` or `private_key`**.

- Password login → `user` + `password`
- Key login → `user` + `private_key`
- You may provide both. Whichever method works is used when connecting.

A password or private key **without** a user is an error.

### Column order

**Order does not matter.** Columns are matched by the names in the header row. The names must be exact, though — a column the screen does not know (`port`, `Name`, `ip`) **stops the import and is named** in the review, so nothing is dropped silently. When the name is close, the right one is suggested (`SSH_PORT` → `ssh_port`). A file without the `name`, `ip_address` or `user` column is reported the same way.

---

## 3. ⚠️ Avoid names that are already in use

**Connection names must be unique across the whole system.**

- Not just within your group — a name already used **in a different source group** also collides.
- **Case is ignored.** `WEB-01` and `web-01` are treated as the same name.

Registration fails if a name is already taken. This can be confusing because the conflicting connection may live in **a group you are not looking at**, so the cause is not obvious.

> **Recommended** — prefix names with the environment or purpose so collisions are unlikely.
> For example: `prod-web-01`, `dev-web-01`, `idc1-db-01`

Duplicates *within your file* are caught at the review step and reported to you.

---

## 4. Writing a CSV file

### Basic layout

```csv
name,description,ip_address,ssh_port,user,password,private_key
web-01,Web server 1,10.0.0.11,22,ubuntu,mypassword,
web-02,Web server 2,10.0.0.12,22,ubuntu,mypassword,
db-01,Database server,10.0.0.21,2222,ubuntu,dbpassword,
```

Leave the last column empty when you are not using a private key. **Keep the trailing comma.**

### Values that contain a comma

Wrap the value in **double quotes**.

```csv
web-02,"Seoul IDC, rack 3",10.0.0.12,22,ubuntu,mypassword,
```

Without quotes the comma is read as a column separator and **every value after it shifts by one position**.

To include a double quote inside a value, write it twice — `"he said ""hello"""`.

### Private keys — line breaks are fine

**Wrap the whole value in double quotes and you can paste multiple lines as they are.**

```csv
name,description,ip_address,ssh_port,user,password,private_key
key-01,Key auth server,10.0.0.31,22,ubuntu,,"«BEGIN line»
«key body — as many lines as needed»
«END line»"
```

Replace `«...»` with the **entire contents of your private key file**, from the first line to the last. The number of lines does not matter.

> A key written on one line with `\n` between its lines is also accepted — the `\n` are turned back into line breaks before registration. A key with real line breaks is used as it is.

### Saving

Save as **UTF-8**. In Excel, choose `CSV UTF-8 (Comma delimited)`. Other encodings may corrupt non-ASCII characters.

---

## 5. Writing an Excel file

The **first sheet** is read. Row 1 is the header and data starts at row 2. Columns and rules are the same as CSV.

| | A | B | C | D | E | F | G |
|---|---|---|---|---|---|---|---|
| **1** | name | description | ip_address | ssh_port | user | password | private_key |
| **2** | web-01 | Web server 1 | 10.0.0.11 | 22 | ubuntu | mypassword | |
| **3** | key-01 | Key auth server | 10.0.0.31 | 22 | ubuntu | | (full private key) |

### Why Excel is often easier

- No need to quote values containing commas — just type them into the cell.
- For multi-line values such as private keys, press `Alt` + `Enter` inside the cell.
- Encoding is not something you have to think about.

### Notes

- **Save as `.xlsx`.** The older `.xls` format cannot be read.
- **Do not password-protect the file.** Protected workbooks cannot be opened.
- Empty rows are skipped, so gaps in the sheet are harmless.

---

## 6. Reading the review screen

After you pick a file, the servers to be registered appear in a table. **Nothing is registered yet.**

- The table shows **#, Name, IP Address, Port, User, Auth**. Passwords and keys are never shown — **Auth** only says which one is used.
- Rows with problems are listed **together with the reason**, as `Row N (name): …`. **N counts data rows only** — the header and empty rows are not counted, so Row 1 is the first server, not spreadsheet row 1.
- **Remove** clears the file so you can pick another or register the group without connections.
- Registration is blocked while any problem remains. Fix the file and import it again.
- **Every problem row is shown at once**, so you do not have to fix them one at a time.

### Common messages

| Message | How to fix |
|---------|-----------|
| Column "…" is not recognized. Did you mean "…"? | Rename the header to the suggested column |
| Column "…" is missing. | Add the column (`name`, `ip_address` and `user` are required) |
| Column "…" appears more than once. | Keep one of the two columns |
| Duplicate name in this file. Names are case-insensitive. | The same name appears more than once in your file. Case-only differences still count |
| Name is required. / IP address is required. / User is required. | Fill in the empty cell |
| Invalid IP address. Each part must be 255 or less. | Check that it has four parts and each is 255 or less |
| Port must be a whole number between 1 and 65535. | The value is out of range, or not a whole number |
| Either a password or a private key is required. | Fill in `password`, `private_key`, or both |
| The legacy .xls format is not supported… | Save the file as `.xlsx` and try again |
| The file is password protected… | Remove the password, save, and upload again |
| The file has no connections… | The file has a header row but no data rows |
| The file is empty… | The file has nothing in it. Start from the template |

A name that is already used **in another group** is not caught at review — registration fails with the server's message instead (see section 3).

---

## 7. Good to know

- A group can hold up to **200 connections**.
- **Exporting** connections (CSV or Excel, from a group's connection list) produces the same columns, but `user`, `password` and `private_key` are left empty — credentials are never written out. Fill them in before importing that file elsewhere.
- Bulk import is available **when creating a new source group**. Adding connections to an existing group from a file is not supported yet.
- If registration fails, **nothing is created — not even the group**. You will never end up with a partially registered group.
