package com.algolearner.platform.judge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static com.algolearner.platform.judge.JudgeFunctionSpec.ValueType.*;
import java.util.List;
import org.junit.jupiter.api.Test;

class JudgeFunctionSpecTest {
    @Test void boundedSignatureRejectsCodeInjectionAndReservedNames() {
        assertThatThrownBy(()->new JudgeFunctionSpec("solve);evil(",List.of(INT),INT)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->new JudgeFunctionSpec("class",List.of(INT),INT)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->new JudgeFunctionSpec("solve",List.of(INT),null)).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void defaultSignatureRoundTripsAndMatchesTypedJson() {
        assertThat(JudgeFunctionSpec.parse(JudgeFunctionSpec.DEFAULT.json())).isEqualTo(JudgeFunctionSpec.DEFAULT);
        JudgeFunctionSpec.DEFAULT.validateTestCase("{\"args\":[[1,2,-3]]}","0");
        assertThat(JudgeFunctionSpec.DEFAULT.matches("3","3\n")).isTrue();
        assertThat(JudgeFunctionSpec.DEFAULT.matches("3","3 garbage")).isFalse();
        assertThat(JudgeFunctionSpec.DEFAULT.matches("3","3\n4")).isFalse();
        assertThatThrownBy(()->JudgeFunctionSpec.DEFAULT.validateInput("{\"args\":[[1]]} {}" )).isInstanceOf(IllegalArgumentException.class);
        assertThat(JudgeFunctionSpec.DEFAULT.matches("3","\"3\"")).isFalse();
    }
    @Test void wrongArgumentCountAndRangeAreRejectedBeforeExecution() {
        assertThatThrownBy(()->JudgeFunctionSpec.DEFAULT.validateInput("{\"args\":[[1]],\"args\":[[2]]}" )).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->JudgeFunctionSpec.DEFAULT.validateInput("{\"args\":[]}")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->JudgeFunctionSpec.DEFAULT.validateInput("{\"args\":[[2147483648]]}")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->JudgeFunctionSpec.DEFAULT.validateInput("{\"args\":[[[1]]]}")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->JudgeFunctionSpec.DEFAULT.validateInput("{\"args\":[null]}")).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void stringsBooleansAndOneDimensionalArraysRemainTyped() {
        var spec=new JudgeFunctionSpec("join",List.of(STRING_ARRAY,BOOLEAN,LONG),STRING);
        spec.validateTestCase("{\"args\":[[\"x\",\"\\u263a\"],true,9223372036854775807]}","\"x\"");
        assertThat(spec.matches("\"line\\n\\\"\\u263a\"","\"line\\n\\\"☺\"")).isTrue();
        var arrays=new JudgeFunctionSpec("positive",List.of(INT_ARRAY),BOOLEAN_ARRAY);
        assertThat(arrays.matches("[true,false]","[true,false]")).isTrue();
        assertThat(arrays.matches("[true,false]","[1,0]")).isFalse();
    }
    @Test void doublesCompareNumericallyWithoutTolerance() {
        var spec=new JudgeFunctionSpec("value",List.of(DOUBLE),DOUBLE);
        assertThat(spec.matches("1.0","1")).isTrue();
        assertThat(spec.matches("1.0","1.000000001")).isFalse();
        assertThat(spec.matches("1.0","NaN")).isFalse();
    }
    @Test void generatedAdaptersCallTheConfiguredFunction() {
        var spec=new JudgeFunctionSpec("concat",List.of(STRING,INT),STRING);
        assertThat(FunctionHarness.javaSource(spec)).contains("new Solution().concat(","String result=", "Codec.value(args.get(1),\"INT\")");
        assertThat(FunctionHarness.pythonSource(spec,"/source")).contains("namespace['concat']", "runpy.run_path('/source/solution.py')");
    }
}
