package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.common.security.AccountAccess;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class BackendReportCompletionTest {
    @Test
    @SuppressWarnings("unchecked")
    void exportsEveryRowBeyondFirstPageAndEscapesCsvAndXlsxAsText() throws Exception {
        var jdbc=mock(NamedParameterJdbcTemplate.class); var access=mock(AccountAccess.class); UUID admin=UUID.randomUUID();
        when(access.activeRole(admin)).thenReturn("ADMIN");
        var result=mock(ResultSet.class);var metadata=mock(ResultSetMetaData.class);
        when(result.getMetaData()).thenReturn(metadata);when(metadata.getColumnCount()).thenReturn(3);
        when(result.getObject(2)).thenReturn("=danger");when(result.getObject(3)).thenReturn("Last row");
        when(jdbc.query(anyString(),any(MapSqlParameterSource.class),any(RowMapper.class))).thenAnswer(inv->{
            RowMapper<List<Object>> mapper=inv.getArgument(2);var rows=new ArrayList<List<Object>>();
            for(int i=0;i<151;i++)rows.add(mapper.mapRow(result,i));return rows;
        });
        var service=new AdminReportExportService(jdbc,access,10000);
        var csv=service.export(admin,"USERS","csv",null,null,"ALL");
        String text=new String(csv.bytes(),StandardCharsets.UTF_8);
        assertThat(text.lines().count()).isEqualTo(152);
        assertThat(text).contains("'=danger").doesNotContain("password_hash");
        var xlsx=service.export(admin,"USERS","xlsx",null,null,"ALL");
        try(var book=new XSSFWorkbook(new ByteArrayInputStream(xlsx.bytes()))) {
            assertThat(book.getSheetAt(0).getLastRowNum()).isEqualTo(151);
            assertThat(book.getSheetAt(0).getRow(151).getCell(0).getCellType()).isEqualTo(org.apache.poi.ss.usermodel.CellType.STRING);
            assertThat(book.getSheetAt(0).getRow(151).getCell(0).getStringCellValue()).isEqualTo("=danger");
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void limitsRejectInsteadOfTruncateAndValidateFiltersBeforeReading() {
        var jdbc=mock(NamedParameterJdbcTemplate.class);var access=mock(AccountAccess.class);UUID admin=UUID.randomUUID();
        when(access.activeRole(admin)).thenReturn("ADMIN");
        when(jdbc.query(anyString(),any(MapSqlParameterSource.class),any(RowMapper.class)))
                .thenReturn(List.of(List.of("1"),List.of("2")));
        var service=new AdminReportExportService(jdbc,access,1);
        assertThatThrownBy(()->service.export(admin,"USERS","csv",null,null,"ALL"))
                .isInstanceOfSatisfying(AppException.class,e->assertThat(e.getErrorCode()).isEqualTo("REPORT_EXPORT_LIMIT_EXCEEDED"));
        assertThatThrownBy(()->service.export(admin,"USERS","pdf",null,null,"ALL")).isInstanceOf(AppException.class);
        assertThatThrownBy(()->service.export(admin,"USERS","csv",Instant.EPOCH,Instant.EPOCH,"ALL")).isInstanceOf(AppException.class);
        assertThatThrownBy(()->service.export(admin,"USERS","csv",null,null,"ACTIVE")).isInstanceOf(AppException.class);
        verify(jdbc,times(1)).query(anyString(),any(MapSqlParameterSource.class),any(RowMapper.class));
    }

    @Test
    void onlyActiveAdminMayExportAndTeacherAnalyticsRequiresOwner() {
        var jdbc=mock(NamedParameterJdbcTemplate.class);var access=mock(AccountAccess.class);UUID student=UUID.randomUUID();
        when(access.activeRole(student)).thenReturn("STUDENT");
        assertThatThrownBy(()->new AdminReportExportService(jdbc,access,100).export(student,"USERS","csv",null,null,"ALL"))
                .isInstanceOf(AppException.class);
        verifyNoInteractions(jdbc);
        var plainJdbc=mock(org.springframework.jdbc.core.JdbcTemplate.class);var analytics=mock(AdminClassAnalyticsService.class);
        UUID teacher=UUID.randomUUID(),classroom=UUID.randomUUID();when(access.activeRole(teacher)).thenReturn("TEACHER");
        when(plainJdbc.query(anyString(),any(RowMapper.class),eq(classroom))).thenReturn(List.of(UUID.randomUUID()));
        var service=new ClassroomAnalyticsService(access,plainJdbc,analytics);
        assertThatThrownBy(()->service.get(teacher,classroom)).isInstanceOf(AppException.class);
        verifyNoInteractions(analytics);
        when(plainJdbc.query(anyString(),any(RowMapper.class),eq(classroom))).thenReturn(List.of(teacher));
        service.get(teacher,classroom);verify(analytics).getClassAnalytics(classroom);
    }
}
