---
slug: building-claudesk
title: Vibe coding a research management and assistant app
date: 2026-12-11T12:00:00-06:00
disableKatex: true
excerpt: "I built Claudesk to try developing an app with coding agents and to keep paper feeds, notes, and project tracking in one local place."
tags:
  - research
  - software
---

<p>I built Claudesk for two reasons. I wanted to try developing an app with coding agents to see what that is like. I also wanted a simpler setup for my own research workflow.</p>

<p>Keeping up with new papers is a pain. I follow several different feeds, and a lot of time goes into sorting through what they send, deciding what to read, and reading it. On top of that, writing notes about individual papers and keeping technical notes for my projects take up a big chunk of my research time. Usually all of this ends up spread across feeds, PDF folders, note apps, and to-do lists, and using a separate chat means supplying the relevant context by hand. I wanted one local place for papers, notes, and projects, with an assistant that can already pull from the same workspace.</p>

<figure>
  <img src="/assets/images/claudesk-blog/overview.webp" alt="Claudesk workspace with sample data showing the paper digest on the left, a selected paper with linked projects and notes in the center, and the chat panel on the right.">
  <figcaption>The main workspace with the paper digest, a selected paper, and the chat panel. Shown with sample data.</figcaption>
</figure>

<h2 id="finding-papers-i-am-likely-to-read">Finding papers I am likely to read <a href="#finding-papers-i-am-likely-to-read" class="header-anchor" aria-label="Link to Finding papers I am likely to read">#</a></h2>

<p>Claudesk pulls recent papers from arXiv, bioRxiv, PubMed, and OpenAlex into one digest and merges duplicates when the same paper shows up in more than one source. Having all four feeds in one list already helps a lot, and the next question is deciding which papers are actually worth opening.</p>

<p>Claudesk ranks candidates in two passes. In the first pass, it turns each paper’s title and abstract along with my configured topic descriptions into local embedding vectors, compares them by vector similarity, and keeps the highest-scoring matches as a shortlist in the right topic area.</p>

<p>Being in the right area does not automatically mean I want to read a paper. Plenty of abstracts use familiar words while covering a different question or method. When I turn on optional LLM scoring, Claudesk sends that shortlist to a language model and asks it to score each title and abstract against a rubric and my research interests, looking at things like topic match, methodological overlap, usefulness, and novelty. The model also writes a short reason for each score, and Claudesk reranks the shortlist and keeps the top results for the digest. In practice, I found this two-step setup works pretty well for picking out which papers to skim first.</p>

<figure>
  <img src="/assets/images/claudesk-blog/digest.webp" alt="Digest view in Claudesk showing the ranked list of papers on the left and the selected paper’s relevance score and short reason on the right.">
  <figcaption>The digest view with the ranked list on the left and the selected paper’s relevance score and short reason on the right.</figcaption>
</figure>

<h2 id="what-happens-after-finding-one">What happens after finding one <a href="#what-happens-after-finding-one" class="header-anchor" aria-label="Link to What happens after finding one">#</a></h2>

<p>Suppose a modeling paper shows up in the digest and looks useful for a project I am working on. I can save it or put it in my reading queue, attach its PDF, and read it right inside the app. As I go through it, I might write a short note about the paper itself or pull the useful parts into a broader technical note. Because the note stays linked to the paper and can link to other related notes, it is much easier to trace where an idea or result came from when I look back weeks later.</p>

<figure>
  <img src="/assets/images/claudesk-blog/note.webp" alt="A reading note in Claudesk showing the linked paper at the top, a link to a related note below the outline, and structured note sections.">
  <figcaption>A reading note with the linked paper at the top and a link to a related note below the outline.</figcaption>
</figure>

<p>Next, I link the paper to the project so it stays tied to my milestones and tasks. If a section suggests something concrete to try, like checking an assumption or comparing a method against what I already use, I drop it into the project’s to-do list before I forget. The chat panel sits on the side the whole time and can read the paper’s PDF, my linked notes, and the project context. For example, I can ask what assumptions the paper makes in its methods section or how its approach compares with what I already wrote down in my notes.</p>

<figure>
  <img src="/assets/images/claudesk-blog/project.webp" alt="A project overview in Claudesk showing the next milestone, milestone progress bar, project description, and a summary noting three open tasks.">
  <figcaption>A project overview with the next milestone, milestone progress, and a count of three open tasks.</figcaption>
</figure>

<h2 id="what-building-it-made-me-think-about">After thoughts <a href="#what-building-it-made-me-think-about" class="header-anchor" aria-label="Link to After thoughts">#</a></h2>

<p>Right now, Claudesk is still a pretty conventional app. It has separate views for papers, notes, tasks, and projects, plus a chat panel on the side. I am still the one clicking between views to file papers, link notes, and update my to-do list.</p>

<p>Over time, I think the conversation itself could replace a lot of the UI and take over most of the project bookkeeping automatically. I imagine finishing a paper and just talking through what I got out of it, how its method relates to what I am working on, and what seems worth trying next. From that conversation, the assistant would link the paper to the right project, update the relevant notes, and add or adjust follow-up tasks as the work moves along.</p>

<p>The source code for Claudesk is on <a href="https://github.com/anyuzx/claudesk">GitHub</a>.</p>
