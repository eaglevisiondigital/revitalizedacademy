package com.revitalizedacademy.wearables

import android.app.Activity
import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView

class HealthPrivacyActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val inset = (32 * resources.displayMetrics.density).toInt()
        setContentView(ScrollView(this).apply {
            addView(TextView(this@HealthPrivacyActivity).apply {
                setPadding(inset, inset, inset, inset)
                textSize = 18f
                text = """
                    ReVitalized Health Connect access

                    This staging app reads the health signals you select, during a sync you start. It sends the selected data to your signed-in staging Progress profile. It has no Health Connect write permission and does not run sync in the background.

                    Available records vary by device, app and permission. Blood pressure sync accepts identified connected cuffs. Manual entries are available in the ReVitalized member app.

                    You can change these permissions in Health Connect and disconnect in ReVitalized device settings.
                """.trimIndent()
            })
        })
    }
}
