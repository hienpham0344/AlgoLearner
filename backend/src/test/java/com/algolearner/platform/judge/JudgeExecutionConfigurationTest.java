package com.algolearner.platform.judge;

import static org.assertj.core.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class JudgeExecutionConfigurationTest {
    private final ApplicationContextRunner context=new ApplicationContextRunner().withUserConfiguration(JudgeExecutionConfiguration.class);
    @Test void absentProviderFailsClosed() {
        context.run(c->assertThatThrownBy(()->c.getBean(JudgeExecutionPort.class).execute(null)).isInstanceOf(JudgeProviderException.class));
    }
    @Test void explicitMockCannotProduceResultsOutsideTestProfiles() {
        context.withPropertyValues("app.judge.provider=mock").run(c->{
            assertThat(c.getBean(JudgeExecutionPort.class)).isNotInstanceOf(MockJudgeExecutionPort.class);
            assertThatThrownBy(()->c.getBean(JudgeExecutionPort.class).execute(null)).isInstanceOf(JudgeProviderException.class);
        });
    }
    @Test void productionCannotEnableSimulationByCombiningProfiles() {
        context.withPropertyValues("spring.profiles.active=production,test", "app.judge.provider=mock").run(c->{
            assertThat(c.getBean(JudgeExecutionPort.class)).isNotInstanceOf(MockJudgeExecutionPort.class);
            assertThatThrownBy(()->c.getBean(JudgeExecutionPort.class).execute(null)).isInstanceOf(JudgeProviderException.class);
        });
    }
    @Test void testProfileExplicitlyPermitsSimulation() {
        context.withPropertyValues("spring.profiles.active=test").run(c->assertThat(c.getBean(JudgeExecutionPort.class)).isInstanceOf(MockJudgeExecutionPort.class));
    }
}
