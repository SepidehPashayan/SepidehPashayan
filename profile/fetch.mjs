import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await fs.readFile(path.join(__dirname, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN provided. Skipping live fetch; render.mjs will use sample data.');
  process.exit(0);
}

const query = `
query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
          edges {
            size
            node { name color }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'profile-cards-builder'
  },
  body: JSON.stringify({ query, variables: { login: config.username } })
});

if (!res.ok) {
  console.error('GitHub GraphQL error:', res.status, await res.text());
  process.exit(1);
}

const json = await res.json();
if (json.errors) {
  console.error('GraphQL errors:', json.errors);
  process.exit(1);
}

const user = json.data.user;
const repos = user.repositories.nodes;
const totalStars = repos.reduce((acc, r) => acc + r.stargazerCount, 0);

const langMap = new Map();
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    const prev = langMap.get(edge.node.name) || { name: edge.node.name, color: edge.node.color || '#3B82F6', size: 0 };
    prev.size += edge.size;
    langMap.set(edge.node.name, prev);
  }
}
const languages = [...langMap.values()].sort((a, b) => b.size - a.size);

const cal = user.contributionsCollection.contributionCalendar;
const days = cal.weeks.flatMap(w => w.contributionDays);

let longestStreak = 0, longestStart = '', longestEnd = '';
let cur = 0, curStart = '';
for (const d of days) {
  if (d.contributionCount > 0) {
    if (cur === 0) curStart = d.date;
    cur++;
    if (cur > longestStreak) {
      longestStreak = cur;
      longestStart = curStart;
      longestEnd = d.date;
    }
  } else {
    cur = 0;
  }
}

let currentStreak = 0, currentStart = '', currentEnd = '';
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount > 0) {
    if (currentStreak === 0) currentEnd = days[i].date;
    currentStart = days[i].date;
    currentStreak++;
  } else if (i < days.length - 1) {
    break;
  }
}

const out = {
  fetchedAt: new Date().toISOString(),
  isSample: false,
  stats: {
    commits: user.contributionsCollection.totalCommitContributions + user.contributionsCollection.restrictedContributionsCount,
    prs: user.contributionsCollection.totalPullRequestContributions,
    issues: user.contributionsCollection.totalIssueContributions,
    stars: totalStars,
    repos: user.repositories.totalCount,
    followers: user.followers.totalCount
  },
  languages,
  streak: {
    total: cal.totalContributions,
    current: currentStreak,
    currentRange: currentStreak ? `${currentStart} → ${currentEnd}` : '—',
    longest: longestStreak,
    longestRange: longestStreak ? `${longestStart} → ${longestEnd}` : '—',
    weeks: cal.weeks
  }
};

await fs.mkdir(path.join(__dirname, 'data'), { recursive: true });
await fs.writeFile(path.join(__dirname, 'data', 'github.json'), JSON.stringify(out, null, 2));
console.log('Saved profile/data/github.json');
