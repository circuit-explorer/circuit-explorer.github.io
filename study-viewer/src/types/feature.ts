export interface FeatureInfo {
  __error?: boolean
  message?: string
  influence?: number
  activation?: number
  token_prob?: number
  pos_str?: string[]
  pos_values?: number[]
  neg_str?: string[]
  neg_values?: number[]
  freq_hist_data_bar_heights?: number[]
  freq_hist_data_bar_values?: number[]
  logits_hist_data_bar_heights?: number[]
  logits_hist_data_bar_values?: number[]
  explanations?: Array<{ model?: string; text?: string; description?: string }>
  top_activations?: Array<{ dataset_id?: string; tokens?: string[]; values?: number[]; maxValue?: number }>
  top_activation_example?: { dataset_id?: string; tokens?: string[]; values?: number[]; maxValue?: number }
  associations?: Array<{
    direction?: string
    otherNodeId?: string
    otherId?: string
    otherDescription?: string
    otherClusterId?: string
    otherClusterName?: string
    weight?: number
    absWeight?: number
  }>
}