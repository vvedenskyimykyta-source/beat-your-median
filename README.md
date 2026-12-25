<a href="https://median.nickvvedenskyi.com"><img src="public/cover.png" alt="Was it a good post, or just a normal one for you? Posts as speech bubbles above and below a line" width="100%"></a>

# Beat your median

**Was it a good post, or just a normal one for you?** Drop your LinkedIn or Instagram export and see which posts did better than your own usual result, and what the good ones share.

[**Open it, median.nickvvedenskyi.com**](https://median.nickvvedenskyi.com). Free, no account. The file stays in your browser.

Benchmarks say what is normal for somebody with 100,000 followers. I do not have 100,000 followers. I wanted to know what is normal for me, and which of my posts did 3 times more than that.

## What you get

- Every post is a bubble on a chart. The line in the middle is your median, every line up is 2 times more. Press a bubble and read the post.
- Your 5 best posts and 5 quiet ones.
- What the good ones share. It asks simple questions, for example if the post starts with "I", has a number in the first line, or went out on a Monday. It says which answers are probably not luck and which could be.
- A ready request for Claude or another AI chat, with your best and quiet posts inside and the numbers already counted.
- A table with a "times your usual" column.

The bakery you see at the start does not exist. I made up its posts and numbers.

## Which files it reads

| Source | How to get it | What to know |
|---|---|---|
| LinkedIn, .xlsx | Profile, Analytics, Post impressions, Export | No texts of posts inside. The sheet "TOP POSTS" has only your best 50, so the median there is too high. The page warns you, and takes "MOST RECENT POSTS" when the file has it |
| Instagram and Facebook, .csv | Meta Business Suite, Insights, Content, Export data | Has captions |
| Threads, TikTok, X | Connect [Buffer](https://buffer.com) to Claude and ask for a table. The page has the request ready to copy | Works only for posts Buffer can see |
| Any table, .csv or .xlsx | 1 row is 1 post, the first row has names | Date, Text, Format, Views. The order does not matter |

I tested it on a table with 90 of my own Threads posts, and on LinkedIn and Instagram files built by the public descriptions of these exports. If your file does not open, [write me an issue](https://github.com/vvedenskyimykyta-source/beat-your-median/issues) with the names of the columns only, no numbers and no texts.

## How it counts

- **Your usual** is the median, the post in the middle. 1 viral post does not move it.
- **Growing account.** When your usual changed 2 times inside the period, the page tells you. Choose "the 20 posts before it", then every post is compared with what was usual at that moment.
- **Fresh posts.** Younger than 3 days they are shown pale and do not count.
- **Period.** All time, or the last 90 or 30 days, when the file has enough posts for it.
- **Weekdays.** They are compared by days and not by posts. 6 posts on 1 lucky Thursday are 1 day.
- **Luck.** Each sign goes through a [Mann-Whitney test](https://en.wikipedia.org/wiki/Mann%E2%80%93Whitney_U_test), then the bar goes up because there are many questions at once ([Benjamini-Hochberg](https://en.wikipedia.org/wiki/False_discovery_rate), 10%). Fewer than 5 posts on one side and it stays silent.

It does not see the picture, the topic or who shared the post. That part is yours.

Reading files is in [`src/read.ts`](src/read.ts), the maths is in [`src/stats.ts`](src/stats.ts), the [tests](src/engine.test.ts) cover both.

## Run it

```bash
npm install
npm run dev
npm test
```

React, TypeScript and Vite, no other libraries. Even .xlsx is opened with what the browser already has.

## Who made it

[Nick Vvedenskyi](https://nickvvedenskyi.com). The logic, the questions and the opinions are mine, the code is written together with Claude. I made it for my own posts and I update it when I need something new. The type is [Geologica](https://github.com/googlefonts/geologica), under the Open Font License.

[MIT](LICENSE)
