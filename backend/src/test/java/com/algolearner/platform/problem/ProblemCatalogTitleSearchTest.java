package com.algolearner.platform.problem;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.algolearner.platform.audit.AuditService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

class ProblemCatalogTitleSearchTest {
    private static final List<String> PREFIXES = List.of("e2e_", "e2e-", "qa_", "qa-", "test_", "[test]", "[e2e]");
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final ProblemCatalogService service =
            new ProblemCatalogService(jdbc, mock(ProblemService.class), mock(AuditService.class));
    private final UUID actor = UUID.randomUUID();

    @BeforeEach
    void stubQueries() {
        when(jdbc.queryForObject(anyString(), anyMap(), eq(Long.class))).thenReturn(42L);
        when(jdbc.query(anyString(), anyMap(), any(RowMapper.class))).thenReturn(List.of());
    }

    @ParameterizedTest
    @ValueSource(strings = {"—", "–", "−", "‐", "‑", "‒", "―", "-"})
    void normalizesAllDashesVietnameseAndWhitespace(String dash) {
        assertThat(ProblemCatalogService.normalizeTitleQuery(
                "  TWO\t Sum\n " + dash + "  TÌM Hai Pha\u0302\u0300n TỬ \u00a0ĐÚNG   "))
                .isEqualTo("two sum-tim hai phan tu dung");
    }

    @Test
    void buildsLiteralPrefixFiltersAndNormalizesOnlyTitleWithSameCountAndPagePredicates() {
        var result = service.browse(actor, " two sum – Tìm   hai phần tử ", ProblemDtos.Difficulty.EASY,
                "array", ProblemDtos.Order.NEWEST, PageRequest.of(2, 150));
        var params = capturedPredicates();
        assertThat(params.values()).containsAll(PREFIXES);
        assertThat(params).containsEntry("q", "two sum-tim hai phan tu")
                .containsEntry("limit", 100).containsEntry("offset", 200L);
        assertThat(result.getData().getPagination().getTotalElements()).isEqualTo(42);
    }

    @ParameterizedTest
    @ValueSource(strings = {"e2e_", "e2e-", "qa_", "qa-", "test_", "[test]", "[e2e]"})
    void explicitPrefixOnlyExemptsThatPrefix(String prefix) {
        service.browse(actor, "  " + prefix.toUpperCase(java.util.Locale.ROOT) + "qa_foo  ", null, null,
                ProblemDtos.Order.NEWEST, PageRequest.of(0, 20));
        var params = capturedPredicates();
        assertThat(params.values()).doesNotContain(prefix);
        assertThat(params.values()).containsAll(PREFIXES.stream().filter(p -> !p.equals(prefix)).toList());
        assertThat(params).containsEntry("q", prefix + "qa_foo");
    }

    @Test
    void savedItemsKeepBookmarksWithAnyPrefix() {
        service.saved(actor, PageRequest.of(0, 20));
        assertThat(capturedPredicates()).containsEntry("actor", actor).doesNotContainKey("q");
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    private Map<String, Object> capturedPredicates() {
        var countSql = ArgumentCaptor.forClass(String.class);
        var rowsSql = ArgumentCaptor.forClass(String.class);
        var params = ArgumentCaptor.forClass(Map.class);
        verify(jdbc).queryForObject(countSql.capture(), anyMap(), eq(Long.class));
        verify(jdbc).query(rowsSql.capture(), params.capture(), any(RowMapper.class));
        String where = countSql.getValue().substring(countSql.getValue().indexOf(" WHERE p.status"));
        assertThat(rowsSql.getValue()).contains(where + " ORDER BY ");
        Map<String, Object> bound = params.getValue();
        if (bound.containsKey("q")) {
            assertThat(where).contains("NOT starts_with(lower(ltrim(r.title))", "normalize(", "regexp_replace(",
                    "r.title, NFD", "strpos(", ":q)>0").doesNotContain("r.statement", "r.editorial", " LIKE ");
        } else {
            assertThat(where).contains("tbl_saved_problem").doesNotContain("starts_with");
        }
        return bound;
    }
}
