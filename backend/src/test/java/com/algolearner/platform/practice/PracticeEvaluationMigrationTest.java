package com.algolearner.platform.practice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

@EnabledIfEnvironmentVariable(named="TEST_DB_URL",matches="jdbc:postgresql:.*_test.*")
class PracticeEvaluationMigrationTest {
    @Test void upgradesLegacySubmissionWithoutInventingHistoricalLimitsOrDestroyingTheResult() throws Exception {
        String schema="migration_"+UUID.randomUUID().toString().replace("-","");
        try(var connection=DriverManager.getConnection(System.getenv("TEST_DB_URL"),System.getenv("TEST_DB_USERNAME"),System.getenv("TEST_DB_PASSWORD"))) {
            var jdbc=new JdbcTemplate(new SingleConnectionDataSource(connection,true));
            jdbc.execute("CREATE SCHEMA "+schema);
            connection.setSchema(schema);
            try {
                jdbc.execute("CREATE TABLE tbl_account(id UUID PRIMARY KEY)");
                jdbc.execute("CREATE TABLE tbl_practice_submission(id UUID PRIMARY KEY,testcase_version INT,verdict VARCHAR(30),tests_passed INT,total_tests INT,runtime_ms INT,memory_kb INT,judge_details TEXT,updated_at TIMESTAMPTZ,submitted_at TIMESTAMPTZ)");
                UUID id=UUID.randomUUID();
                jdbc.update("INSERT INTO tbl_practice_submission VALUES(?,4,'WRONG_ANSWER',1,2,57,1024,'old details',now(),now())",id);
                try(var stream=getClass().getResourceAsStream("/db/migration/V202612040002__practice_evaluation_history.sql")) {
                    jdbc.execute(new String(stream.readAllBytes(),StandardCharsets.UTF_8));
                }
                var row=jdbc.queryForMap("SELECT * FROM tbl_practice_evaluation WHERE submission_id=?",id);
                assertThat(row.get("trigger_type")).isEqualTo("LEGACY_BASELINE");
                assertThat(row.get("runtime_ms")).isEqualTo(57);
                assertThat(row.get("judge_details")).isEqualTo("old details");
                assertThat(row.get("execution_config")).isNull();
                assertThat(row.get("testcase_snapshot")).isNull();
                assertThat(jdbc.queryForObject("SELECT verdict FROM tbl_practice_submission WHERE id=?",String.class,id)).isEqualTo("WRONG_ANSWER");
                assertThatThrownBy(()->jdbc.update("DELETE FROM tbl_practice_evaluation WHERE submission_id=?",id)).isInstanceOf(org.springframework.dao.DataAccessException.class);
                assertThat(jdbc.queryForObject("SELECT relrowsecurity FROM pg_class WHERE oid='tbl_practice_evaluation'::regclass",Boolean.class)).isTrue();
            } finally { connection.setSchema("public");jdbc.execute("DROP SCHEMA "+schema+" CASCADE"); }
        }
    }
}
