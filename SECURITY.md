# Security

## Repository Hardening

This project implements four layers of commit integrity and CI protection.

### 1. Branch Protection (GitHub Settings)

Configure manually in GitHub → Settings → Branches → Add rule for `main`:

- [x] **Require a pull request before merging**
  - Require approvals: 0 (solo project, but enforces PR workflow)
- [x] **Require status checks to pass before merging**
  - Required checks: `test (20)`, `test (22)` (from CI workflow)
- [x] **Require signed commits**
- [x] **Do not allow bypassing the above settings**
- [ ] Require linear history (optional — keeps git log clean)

### 2. Signed Commits (GPG)

Every commit must be GPG-signed to verify author identity.

**One-time setup (macOS):**

```bash
# Install GPG
brew install gnupg

# Generate a key (use your GitHub email)
gpg --full-generate-key
# Choose: RSA and RSA, 4096 bits, no expiration, your real name + GitHub email

# Get your key ID
gpg --list-secret-keys --keyid-format=long
# Look for: sec   rsa4096/YOUR_KEY_ID  ← copy this part

# Export public key and add to GitHub
gpg --armor --export YOUR_KEY_ID
# Copy the output → GitHub → Settings → SSH and GPG keys → New GPG key → Paste

# Configure git to sign all commits
git config --global user.signingkey YOUR_KEY_ID
git config --global commit.gpgsign true
git config --global tag.gpgsign true

# Tell GPG where to prompt for passphrase (macOS)
echo "pinentry-program $(which pinentry-mac)" >> ~/.gnupg/gpg-agent.conf
gpgconf --kill gpg-agent
```

**If you don't have pinentry-mac:**
```bash
brew install pinentry-mac
```

**Verify it works:**
```bash
echo "test" | gpg --clearsign
# Should prompt for passphrase and output signed text
```

### 3. Pre-Commit Hooks (Husky)

Installed automatically via `npm install` (the `prepare` script runs `husky`).

- **pre-commit**: Runs `vitest run` — blocks commit if any test fails
- **commit-msg**: Runs `commitlint` — blocks commit if message doesn't follow Conventional Commits

### 4. CI Pipeline (GitHub Actions)

Runs on every push to `main` and every PR targeting `main`:

- Tests against Node.js 20 and 22
- Runs full test suite (`npm test`)
- Runs production build (`npm run build`)
- Must pass before PR can merge (enforced by branch protection)

---

## Conventional Commits

All commit messages must follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add BNPL stress composite to reference data
fix: ratchet not applying when price equals limit
docs: update README with cost analysis table
test: add edge cases for computeAutoSignals
refactor: extract sentiment engine to engine/sentiment.js
chore: update vitest to v3.1
```

**Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `ci`, `perf`, `build`

---

## Workflow

```bash
# 1. Create feature branch
git checkout -b feat/add-spy-dma-reference

# 2. Make changes, commit (hooks run automatically)
git add .
git commit -m "feat: add SPY DMA reference label to sentiment engine"
# → pre-commit: tests run
# → commit-msg: conventional commit validated
# → commit is GPG-signed

# 3. Push and open PR
git push origin feat/add-spy-dma-reference
# → GitHub Actions CI runs tests on Node 20 + 22
# → Branch protection requires CI to pass

# 4. Merge PR on GitHub (squash or merge commit)
# → main stays clean
```

---

## API Key Security

- API keys are **never committed** to the repository (`.env` is in `.gitignore`)
- `.env.example` contains placeholder values only
- Keys entered via the UI are stored in browser `localStorage` — never transmitted beyond Finnhub/FRED APIs
- Phase 2 will move keys to AWS Secrets Manager for server-side operations

---

## Reporting Vulnerabilities

This is a personal project. If you find a security issue, please open a GitHub issue or contact the maintainer directly.
