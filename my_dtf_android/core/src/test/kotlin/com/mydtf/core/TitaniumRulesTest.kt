package com.mydtf.core
import kotlin.test.*
class TitaniumRulesTest {
 @Test fun searchNormalizesArabicAndFrench(){
   assertTrue(TitaniumRules.matches("طلبية ٢٨","طَلَبِيَّة","28"))
   assertTrue(TitaniumRules.matches("eco 01","ECO-01"))
   assertTrue(TitaniumRules.matches("impression","Impréssion"))
   assertFalse(TitaniumRules.matches("","ECO-01"))
   assertFalse(TitaniumRules.matches("29","ECO-28"))
 }
 @Test fun freshnessAndUnknownValues(){
   assertTrue(TitaniumRules.currentAge(45));assertFalse(TitaniumRules.currentAge(46));assertFalse(TitaniumRules.currentAge(-16));assertFalse(TitaniumRules.currentAge(null))
   assertNull(TitaniumRules.percent(Double.NaN));assertNull(TitaniumRules.percent(101.0));assertEquals(78,TitaniumRules.percent(78.9))
   assertNull(TitaniumRules.remaining(2.0,1.0,false));assertNull(TitaniumRules.remaining(2.0,3.0,true));assertEquals(1.0,TitaniumRules.remaining(2.0,1.0,true)!!,0.0001)
 }
}