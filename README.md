# Jason Loi

Personal site. Static HTML and CSS, published by GitHub Pages from the repository root. [`.nojekyll`](.nojekyll) keeps Pages from running the files through Jekyll.

Canonical URL: [https://jasonloi.com](https://jasonloi.com). The custom domain is attached separately — do not add a `CNAME` here.

## Placeholders

Search `index.html` for each token, replace it, and remove the surrounding `<mark class="placeholder">` so the copper underline goes away. `[STARTUP NAME]` appears twice.

| Token | Replace with |
| --- | --- |
| `[STARTUP NAME]` | Company name |
| `[FOUNDED]` | When the company started |
| `[ONE-LINE DESCRIPTION]` | What the company does. Delete the line if you don't want it |
| `[PALANTIR START]` | Start date at Palantir |
| `[PALANTIR END]` | End date at Palantir |
| `[SCHOOL]` | School |
| `[DEGREE]` | Degree |
| `[EDUCATION START]` | Start of that program |
| `[EDUCATION END]` | End of that program |
| `[EMAIL]` | Contact email |
| `[LINKEDIN]` | LinkedIn profile URL |
| `[GITHUB]` | GitHub profile URL |
| `[X]` | X profile URL |

Contact rows are text until a real address exists. Swap the mark for a link:

```html
<dd><a href="mailto:you@example.com">you@example.com</a></dd>
<dd><a rel="me" href="https://www.linkedin.com/in/your-handle">LinkedIn</a></dd>
<dd><a rel="me" href="https://github.com/your-handle">GitHub</a></dd>
<dd><a rel="me" href="https://x.com/your-handle">X</a></dd>
```

The meta description and `og.png` leave the startup name out on purpose. Update both once the name is final.
