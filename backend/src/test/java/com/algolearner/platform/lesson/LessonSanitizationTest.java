package com.algolearner.platform.lesson;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class LessonSanitizationTest {

    @Test
    void stripsScriptsInlineHandlersAndJavascriptUrlsWhilePreservingMarkdownCodeAndKatex() {
        String raw = String.join("\n\n",
                "## Complexity notes",
                "```python\nprint(5)\n# <script>keep_inside_code_fence()</script>\n```",
                "Inline code `<img src=x onerror=alert(1)>` stays literal.",
                "Inline math $O(n \\log n)$.",
                "$$\\sum_{i=1}^{n} i$$",
                "<script>window.__xss = true;</script>",
                "<img src=\"x\" onerror=\"window.__xss=1\" onload='evil()'>",
                "<a href=\"javascript:alert(1)\">Raw HTML link</a>",
                "[QA link](javascript:alert('xss'))");

        String sanitized = LessonService.sanitizeContent(raw);

        assertThat(sanitized)
                .contains("## Complexity notes")
                .contains("```python\nprint(5)\n# <script>keep_inside_code_fence()</script>\n```")
                .contains("`<img src=x onerror=alert(1)>`")
                .contains("$O(n \\log n)$")
                .contains("$$\\sum_{i=1}^{n} i$$")
                .contains("<img src=\"x\">")
                .contains("<a href=\"#\">Raw HTML link</a>")
                .contains("[QA link](#)")
                .doesNotContain("window.__xss = true")
                .doesNotContain("onerror=\"window.__xss=1\"")
                .doesNotContain("onload=")
                .doesNotContain("javascript:alert");
    }
}
