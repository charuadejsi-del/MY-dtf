package com.mydtf.client.data

import com.mydtf.core.tr

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Profile(
    val id: String,
    val role: String = "client",
    @SerialName("full_name") val fullName: String,
    val phone: String,
    val wilaya: String? = null,
    val commune: String? = null,
    val address: String? = null,
    @SerialName("special_price") val specialPrice: Double? = null,
    /** Code client (00001), créé à l'inscription ; affiché sur le bon de retrait à la place du nom. */
    @SerialName("client_code") val clientCode: String? = null,
    @SerialName("must_change_password") val mustChangePassword: Boolean = false,
)

@Serializable
data class ClientTrustInfo(val trusted:Boolean=false,val mode:String="auto",val delivered:Int=0,val threshold:Int=10)

@Serializable
data class Rating(val stars: Int, val comment: String? = null)

@Serializable
data class PriceTier(@SerialName("min_m") val minM: Double, val price: Double)

@Serializable
data class Settings(
    @SerialName("price_per_meter") val pricePerMeter: Double,
    @SerialName("min_order_amount") val minOrderAmount: Double,
    @SerialName("meter_rounding_step") val meterRoundingStep: Double,
    @SerialName("film_width_cm") val filmWidthCm: Double,
    @SerialName("gap_cm") val gapCm: Double,
    @SerialName("allow_rotation") val allowRotation: Boolean,
    @SerialName("workshop_name") val workshopName: String,
    @SerialName("workshop_phone") val workshopPhone: String? = null,
    @SerialName("workshop_address") val workshopAddress: String? = null,
    @SerialName("is_open") val isOpen: Boolean = true,
    @SerialName("open_note") val openNote: String? = null,
    @SerialName("price_tiers") val priceTiers: List<PriceTier> = emptyList(),
    /** Livraison gratuite quand le prix de la commande dépasse ce montant (0 = jamais). */
    @SerialName("free_ship_min") val freeShipMin: Double = 0.0,
)

/** Service d'impression (DTF, UV DTF, UV DTF TPU…) avec son propre prix au mètre. */
@Serializable
data class Service(
    val id: String,
    val name: String,
    val description: String? = null,
    val icon: String? = null,
    @SerialName("price_per_meter") val pricePerMeter: Double = 0.0,
    @SerialName("min_order_amount") val minOrderAmount: Double = 0.0,
    @SerialName("price_tiers") val priceTiers: List<PriceTier> = emptyList(),
    val active: Boolean = true,
    val sort: Int = 0,
    @SerialName("has_material") val hasMaterial: Boolean = false,
    @SerialName("cut_mode") val cutMode: String = "none",
    @SerialName("cut_fee") val cutFee: Double = 0.0,
) { val hasOptions: Boolean get() = hasMaterial || cutMode != "none" }

@Serializable data class OptionColor(val id: Int, val name: String, val hex: String = "#000000", val active: Boolean = true, val sort: Int = 0)
data class OrderOptions(val material: String?, val color: String?, val cut: Boolean)

@Serializable
data class Order(
    val id: String,
    val code: Long,
    val status: String,
    @SerialName("stop_requested_at") val stopRequestedAt: String? = null,
    @SerialName("estimated_length_cm") val estimatedLengthCm: Double,
    @SerialName("final_length_cm") val finalLengthCm: Double? = null,
    @SerialName("billed_meters") val billedMeters: Double,
    @SerialName("print_amount") val printAmount: Double,
    @SerialName("delivery_mode") val deliveryMode: String,
    @SerialName("delivery_fee") val deliveryFee: Double = 0.0,
    /** Prix de livraison payé au livreur (Yalidine), hors montant de la commande. */
    @SerialName("ship_fee") val shipFee: Double? = null,
    @SerialName("ship_wilaya") val shipWilaya: String? = null,
    @SerialName("ship_commune") val shipCommune: String? = null,
    val carrier: String? = null,
    @SerialName("tracking_number") val trackingNumber: String? = null,
    @SerialName("ship_status") val shipStatus: String? = null,
    @SerialName("ship_status_raw") val shipStatusRaw: String? = null,
    @SerialName("ship_cod") val shipCod: Double? = null,
    @SerialName("ship_events") val shipEvents: List<ShipEvent>? = null,
    @SerialName("amount_paid") val amountPaid: Double = 0.0,
    @SerialName("reject_reason") val rejectReason: String? = null,
    @SerialName("cancel_fee") private val cancelFeeRaw: Double? = null,
    @SerialName("cancel_meters") private val cancelMetersRaw: Double? = null,
    @SerialName("cancel_reason") val cancelReason: String? = null,
    @SerialName("opt_label") val optLabel: String? = null,
    @SerialName("opt_cut") val optCut: Boolean = false,
    @SerialName("cut_done_at") val cutDoneAt: String? = null,
    @SerialName("client_note") val clientNote: String? = null,
    @SerialName("order_kind") val orderKind: String? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("pickup_code") val pickupCode: String? = null,
    @SerialName("courier_state") val courierState: String? = null,
    @SerialName("service_id") val serviceId: String? = null,
    @SerialName("needs_confirmation") val needsConfirmation:Boolean=false,
    @SerialName("reward_gross_amount") val rewardGrossAmount: Double? = null,
    @SerialName("reward_discount_amount") val rewardDiscountAmount: Double = 0.0,
) {
    val total: Double get() = printAmount + deliveryFee
    val cancelFee: Double get() = cancelFeeRaw ?: 0.0
    val cancelMeters: Double get() = cancelMetersRaw ?: 0.0
    val remaining: Double get() = (total - amountPaid).coerceAtLeast(0.0)
}

/** Étape de suivi renvoyée par la société de livraison (s = statut, d = date, w = lieu). */
@Serializable
data class ShipEvent(val s: String? = null, val d: String? = null, val w: String? = null)

/** Libellés client des états de colis (normalisés par le serveur). */
val shipLabels = mapOf(
    "created" to tr("سُجّل الطرد عند شركة التوصيل"), "pending" to tr("جاهز للإرسال"), "picked" to tr("استلمته شركة التوصيل"),
    "transit" to tr("في الطريق إليك"), "hub" to tr("وصل إلى مكتب ولايتك"), "out" to tr("خرج للتوصيل — ترقّب الاتصال"),
    "attempt" to tr("لم نتمكن من الوصول إليك — أجب على الهاتف"), "hold" to tr("معلّق مؤقتاً"), "delivered" to tr("سُلّم"),
    "returned" to tr("أُرجع إلى الورشة"), "cancelled" to tr("أُلغي"),
)

@Serializable
data class OrderImage(
    val id: String,
    @SerialName("storage_path") val storagePath: String,
    @SerialName("width_cm") val widthCm: Double,
    @SerialName("height_cm") val heightCm: Double,
    val quantity: Int,
    @SerialName("thumb_path") val thumbPath: String? = null,
    val storage: String = "supabase",
    @SerialName("file_name") val fileName: String? = null,
    @SerialName("file_size") val fileSize: Long? = null,
    @SerialName("r2_deleted_at") val r2DeletedAt: String? = null,
)

@Serializable
data class OrderEvent(
    val id: Long,
    @SerialName("from_status") val fromStatus: String? = null,
    @SerialName("to_status") val toStatus: String? = null,
    val note: String? = null,
    @SerialName("created_at") val createdAt: String,
)

@Serializable
data class AppNotification(
    val id: Long,
    @SerialName("order_id") val orderId: String? = null,
    val title: String,
    val body: String? = null,
    val read: Boolean = false,
    @SerialName("created_at") val createdAt: String,
)

@Serializable
data class NewProfile(
    val id: String,
    val role: String = "client",
    @SerialName("full_name") val fullName: String,
    val phone: String,
    val wilaya: String?,
    val commune: String?,
    val address: String?,
)

@Serializable
data class NewOrderImage(
    @SerialName("order_id") val orderId: String,
    @SerialName("storage_path") val storagePath: String,
    @SerialName("width_cm") val widthCm: Double,
    @SerialName("height_cm") val heightCm: Double,
    val quantity: Int,
    @SerialName("thumb_path") val thumbPath: String? = null,
    val storage: String = "supabase",
    @SerialName("file_name") val fileName: String? = null,
    @SerialName("file_size") val fileSize: Long? = null,
)

@Serializable
data class ChatMessage(
    val id: Long,
    @SerialName("client_id") val clientId: String,
    @SerialName("from_staff") val fromStaff: Boolean,
    @SerialName("order_id") val orderId: String? = null,
    val body: String,
    @SerialName("read_by_client") val readByClient: Boolean = true,
    @SerialName("created_at") val createdAt: String,
)

@Serializable
data class NewChatMessage(
    @SerialName("client_id") val clientId: String,
    @SerialName("sender_id") val senderId: String,
    @SerialName("from_staff") val fromStaff: Boolean = false,
    @SerialName("order_id") val orderId: String? = null,
    val body: String,
)
