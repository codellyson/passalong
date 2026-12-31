---
title: "How to track customer feature requests, from first ask to shipped"
date: 2026-12-22
description: A simple way for a small team to track feature requests. What to write down, how to handle repeats, how to decide and say no, and how to tell customers when it ships.
draft: false
---

A customer asks for something in chat. Someone says "good idea, I will pass it on". A month later
nobody remembers who asked, three more people have asked for the same thing in other words, and the
developer who built it does not know there is anyone to tell.

Collecting requests is the easy part. The hard part is keeping the link between the customer who
asked and the work that answers them. This guide covers a way to do that without a large process.

## What to write down

Five things, each time:

1. **Their words.** Copy what they wrote. "I do my invoices at night and the screen hurts my eyes"
   tells you more than "wants dark mode".
2. **Who asked**, so you can go back to them.
3. **Where**: which product and which page.
4. **What they were trying to do.** If it is not clear, ask. It is one question, and it often changes
   what you build.
5. **What kind it is**: a feature, a bug or a question. A bug should not wait behind ideas.

Leave out scores and long forms. If it takes more than a minute, people stop doing it.

## Repeats are the useful part

Three customers will ask for one thing in three ways: "dark mode", "a night theme", "the page is too
bright". Counted separately they look like three small ideas. Together they are the most wanted
thing on the list.

- **Join them** under one request, and keep every customer's own words.
- **Keep every name.** Each of them expects an answer.
- **Be ready to split them.** Two requests that look the same sometimes need different fixes.

The count is a reason to look, not a decision. Ten people may ask for something that does not fit
your product, and one may point out what stops everybody.

## Decide, and say so

Go through new requests once a week. Each one gets one of three answers:

| Answer | What it means | What the customer hears |
|---|---|---|
| Build it | It becomes work, with their words attached | "We are going to do this" |
| Same as another | It joins the request that is already there | "Others asked for this too" |
| Not now | You are not doing it, and you wrote down why | The reason |

There is no "maybe" in that table. A list of maybes grows until nobody opens it.

Saying no is part of the job. A short reason is kinder than silence:

> Thank you for this. We are not adding invoice templates for now, because we are working on
> payments first. We have kept your note and will write to you if that changes.

## Keep the request and the work connected

This is where most setups break. Requests live in one tool and development in another, and a person
copies between them. The developer does not see the customer's words, and the person who talks to
customers does not see the progress.

Whatever you use, check that:

- the person building can read what customers said
- the person who talks to customers can see how far it has got, without asking
- when it ships, somebody knows exactly who to tell

## Tell them when it ships

It is the step teams skip most, and it is the one customers remember. Tell everyone who asked, not
only the first person. Write it once it is live, not when the code is finished:

> You asked for a darker screen for working at night. It is live now, under Settings → Appearance.

## When a spreadsheet is enough

If you get a few requests a month and one person handles them, use a spreadsheet with six columns:
date, customer, their words, kind, decision and shipped on. It is free and it works.

It stops working when two people edit it, when repeats are hard to spot, or when a developer has to
be asked "is this done yet?" more than once a week.

## How Passalong handles it

[Passalong](/) handles customer requests on the same board where the work gets done.

- **Requests arrive from your own app.** A developer connects it once through [the API](/docs/api).
  Each request gets a title and a label, and one that looks like another is pointed out. A person
  decides.
- **Three answers.** Build this, Same as another, or Not now with a reason.
- **Build this puts it on the board**, with what customers said attached. A teammate or an AI agent
  takes it, and finishes it with proof.
- **Anyone on the team can follow it** in the browser.
- **Replies** go back to the customer through your app.
- **Shipped** is a button you press when customers can use it. Passalong tells your app, for every
  customer who asked.

Customers without your app can write in a chat on your website, and each conversation arrives as a
request too. It is not a full support desk: there is no shared email inbox, phone line or public voting
page. A request made by phone can go on the board as ordinary work, but it is not counted with the
others. [Working with customer requests](/docs/requests) shows each step.

Requests are one part of it. [Your team's planned work](/learn/project-management-with-ai-agents)
and [errors from your server](/docs/integrations#errors) are on the same board, so nobody copies
anything between tools.

The Starter plan is free for a team of two. [Start in the browser](/hub).
