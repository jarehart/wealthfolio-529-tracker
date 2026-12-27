# 529 Education Tracker

An independent add-on for Wealthfolio.
Tested with Wealthfolio 3.14.1 web.

## Install

1. Download `family-toolkit-education-529-0.1.0.zip` from [GitHub Releases](https://github.com/jarehart/wealthfolio-529-tracker/releases/latest), or build it from source.
2. In Wealthfolio, open **Settings → Add-ons → Install from file**.
3. Select the installable ZIP, review the permissions, and open the add-on from the sidebar.

## Use

Open **529 Education**, choose the existing account, and select **Import PDF**, **Import statement** for CSV or pasted figures, or **Enter manually**. Check the date, contributions, units, reported value and known cost basis in the preview before saving. Use the synthetic files in `fixtures/` to try the workflow. PDFs need selectable text.

## Access and privacy

- `accounts.getAll` lists existing accounts in the active profile.

[Privacy notes](PRIVACY.md)

## Build from source

Requires Node.js 22.18 or newer, pnpm 9.15.4, and Python 3.

```sh
pnpm install --frozen-lockfile
pnpm verify
```

The installable ZIP and SHA-256 checksum are written to `dist/`. Tests use synthetic data.

## License

[MIT](LICENSE) for the original add-on code. See the [third-party notices](THIRD_PARTY_NOTICES.md)
for bundled libraries. Wealthfolio supplies the host runtime.

[Made by Jonathan](https://jarehart.com/)
